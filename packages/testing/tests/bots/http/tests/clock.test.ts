import { AsyncLocalStorage } from 'node:async_hooks';

import { test } from '@seedcord/testing';
import { Routes } from 'discord-api-types/v10';
import { expect, vi } from 'vitest';

import { scheduler } from './scheduler';

import type { TestCore, TestGuild } from '@seedcord/testing';

const MINUTE_MS = 60 * 1000;

// the real timer, saved before a test fakes the clock
const realSetTimeout = setTimeout;
const database = (ms: number): Promise<void> => new Promise((resolve) => void realSetTimeout(resolve, ms));

// don't use a real timer here. on Windows, even a 5ms timer can take longer than the kit's WORK_GRACE_MS
async function shortWork(): Promise<void> {
    // run more turns than the kit's QUIET_TURNS, otherwise the test would pass without the extra wait it checks
    for (let turn = 0; turn < 10; turn += 1) await new Promise((resolve) => void setImmediate(resolve));
}

const post = (core: TestCore, guild: TestGuild): Promise<unknown> =>
    core.rest.post(Routes.channelMessages(guild.general.id), { body: { content: 'news' } });

test('advance() waits for the promise that a timer returns', async ({ guild, core, discord }) => {
    // eslint-disable-next-line @typescript-eslint/no-misused-promises -- bots do this, and the test is about it
    setTimeout(async () => {
        await database(100);
        await post(core, guild);
    }, MINUTE_MS);

    await discord.advance(MINUTE_MS);

    expect(guild.general.messages).toHaveLength(1);
});

test('a timer keeps the async context of the code that started it', async ({ discord }) => {
    const context = new AsyncLocalStorage<string>();
    const seen: unknown[] = [];
    context.run('timeout', () => void setTimeout(() => seen.push(context.getStore()), MINUTE_MS));
    const interval = context.run('interval', () => setInterval(() => seen.push(context.getStore()), MINUTE_MS));

    await discord.advance(MINUTE_MS);
    clearInterval(interval);

    expect(seen).toEqual(['timeout', 'interval']);
});

test.runIf(scheduler)('advance() ends a scheduler.wait() on Workers', async ({ discord }) => {
    const waited = scheduler?.wait(MINUTE_MS);
    await discord.advance(MINUTE_MS);
    await expect(waited).resolves.toBeUndefined();

    await expect(scheduler?.wait(MINUTE_MS, { signal: AbortSignal.abort() })).rejects.toThrow('abort');
});

test("advance() doesn't run a timer that's due after it", { timeout: 20_000 }, async ({ discord }) => {
    const tomorrow = vi.fn();
    setTimeout(tomorrow, 24 * 60 * MINUTE_MS);

    // 60 jumps because the bug only showed when the clock's own tick came in the middle of a jump
    for (let jump = 0; jump < 60; jump += 1) await discord.advance(5);

    expect(tomorrow).not.toHaveBeenCalled();
});

test("advance() also waits for short work when the timer doesn't return its promise", async ({
    guild,
    core,
    discord
}) => {
    setTimeout(() => void shortWork().then(() => post(core, guild)), MINUTE_MS);

    await discord.advance(MINUTE_MS);

    expect(guild.general.messages).toHaveLength(1);
});

test("advance() doesn't wait forever for a loop on a timer", async ({ guild, core, discord }) => {
    // eslint-disable-next-line @typescript-eslint/no-misused-promises -- bots do this, and the test is about it
    setTimeout(async () => {
        for (;;) {
            await post(core, guild);
            await new Promise((resolve) => void setTimeout(resolve, MINUTE_MS));
        }
    }, MINUTE_MS);

    await discord.advance(MINUTE_MS);
    await discord.advance(MINUTE_MS);

    expect(guild.general.messages).toHaveLength(2);
});
