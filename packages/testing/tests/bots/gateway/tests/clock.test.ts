import { scheduler, setTimeout as sleep } from 'node:timers/promises';

import { test } from '@seedcord/testing';
import { TextChannel } from 'discord.js';
import { expect, vi } from 'vitest';

import { setupError } from './setupError';

const HOUR_MS = 60 * 60 * 1000;

// the real timer, saved before a test fakes the clock
const realSetTimeout = setTimeout;
// for a test that already used some of its timeout
const realWait = (ms: number): Promise<void> => new Promise((resolve) => void realSetTimeout(resolve, ms));

test('advance() moves every clock that a bot can read', async ({ discord }) => {
    const clocks = {
        date: () => Date.now(),
        performance: () => performance.now(),
        // node 24 doesn't have it
        ...('Temporal' in globalThis && { temporal: () => Temporal.Now.instant().epochMilliseconds })
    };
    for (const [name, now] of Object.entries(clocks)) {
        const before = now();
        await discord.advance(HOUR_MS);
        expect(now() - before, name).toBeGreaterThanOrEqual(HOUR_MS);
    }
});

test.for([
    { name: 'Date.now()', now: () => Date.now() },
    // eslint-disable-next-line unicorn/prefer-date-now -- the test is about new Date()
    { name: 'new Date()', now: () => Number(new Date()) },
    { name: 'performance.now()', now: () => performance.now() }
])('a loop can wait for $name to move', async ({ now }, { discord }) => {
    await discord.advance(HOUR_MS);
    const end = now() + 100;
    // without this limit, a broken clock would freeze the whole test run
    const limit = vi.getRealSystemTime() + 1000;
    while (now() < end && vi.getRealSystemTime() < limit);
    expect(now()).toBeGreaterThanOrEqual(end);
});

test('advance() only moves the clock forward', async ({ discord }) => {
    for (const ms of [-1, NaN, Infinity]) {
        await expect(discord.advance(ms)).rejects.toThrow('milliseconds');
    }
    await discord.advance(0);
});

test("a date before Discord's first id is an error", ({ guild }) => {
    vi.setSystemTime(0);
    expect(() => guild.member('alice')).toThrow(setupError('start in 2015'));
});

test("a stuck action fails before the test's own timeout", { timeout: 2000 }, async ({ discord, guild }) => {
    await realWait(600);
    const sent = Promise.withResolvers<never>();
    // a slow route doesn't work here because discord.js cancels its request after 15 seconds
    vi.spyOn(TextChannel.prototype, 'send').mockReturnValueOnce(sent.promise);

    const joining = expect(guild.join('alice')).rejects.toThrow(/still working [01]\.\ds after alice joined/);
    await expect(discord.advance(HOUR_MS)).rejects.toThrow('still working');
    await joining;

    // settle this promise because the test's cleanup also waits for it
    sent.reject(new Error('too slow'));
    await discord.advance(0);
    discord.expectError('too slow');
});

// the test run fails with an unhandled rejection if an action rejects before its await
test('an action that fails during advance() can still be awaited after it', async ({ discord, guild }) => {
    const alice = guild.member('alice');
    const actions = {
        '@everyone': () => alice.addRole(guild.everyone),
        'already has a member': () => guild.join('alice'),
        "the bot's own pages": () => alice.visit('https://example.com')
    };
    for (const [reason, start] of Object.entries(actions)) {
        const failing = start();
        await discord.advance('1s');
        await expect(failing).rejects.toThrow(setupError(reason));
    }
});

test('two calls to advance() at once get an error', async ({ discord }) => {
    const first = discord.advance('1m');
    await expect(discord.advance('1m')).rejects.toThrow(setupError('another discord.advance()'));
    await first;
    await discord.advance('1m');
});

test('advance() throws an error with a hint when it runs too long', { timeout: 1500 }, async ({ discord }) => {
    await realWait(600);
    const timer = setInterval(() => undefined, 1);
    await expect(discord.advance(1000 * HOUR_MS)).rejects.toThrow('timers on the way');
    clearInterval(timer);
});

test('advance() ends a wait from node:timers/promises', async ({ discord }) => {
    const waited = Promise.all([sleep(HOUR_MS, 'done'), scheduler.wait(HOUR_MS)]);
    await discord.advance(HOUR_MS);
    await expect(waited).resolves.toEqual(['done', undefined]);
});
