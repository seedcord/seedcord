import { AsyncLocalStorage } from 'node:async_hooks';
import * as timers from 'node:timers';
import timersPromises, { setInterval as every, setTimeout as sleep } from 'node:timers/promises';
import { promisify } from 'node:util';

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

test('advance() ends every wait from node:timers/promises', async ({ discord }) => {
    const imported = await import('node:timers/promises');
    const waited = Promise.all([
        sleep(MINUTE_MS, 'named'),
        imported.setTimeout(MINUTE_MS, 'import()'),
        timersPromises.setTimeout(MINUTE_MS, 'default'),
        timersPromises.scheduler.wait(MINUTE_MS)
    ]);
    await discord.advance(MINUTE_MS);
    await expect(waited).resolves.toEqual(['named', 'import()', 'default', undefined]);

    const signal = AbortSignal.abort('undo');
    const aborted = { name: 'AbortError', code: 'ABORT_ERR', cause: 'undo' };
    await expect(sleep(MINUTE_MS, undefined, { signal })).rejects.toMatchObject(aborted);
});

test('advance() runs a loop over setInterval() from node:timers/promises', async ({ discord }) => {
    const start = Date.now();
    const ticks: [string, number][] = [];
    const counting = (async () => {
        for await (const tick of every(MINUTE_MS, 'tick')) {
            ticks.push([tick, Math.round((2 * (Date.now() - start)) / MINUTE_MS) / 2]);
            if (ticks.length === 4) break;
            // the next two runs start late because the first one takes 2 minutes. they also start late in production
            await sleep(ticks.length === 1 ? 2 * MINUTE_MS : MINUTE_MS / 2);
        }
    })();

    await discord.advance(4 * MINUTE_MS);
    await counting;

    expect(ticks).toEqual([1, 3, 3.5, 4].map((minute) => ['tick', minute]));
});

test('a timer can stop a loop over setInterval() that blocks for longer than its interval', async ({ discord }) => {
    const stop = new AbortController();
    setTimeout(() => stop.abort(), 100);
    let runs = 0;
    for await (const tick of every(1, 'tick')) {
        expect(tick).toBe('tick');
        const end = Date.now() + 5;
        while (Date.now() < end);
        runs += 1;
        // without a limit, a broken loop would hang the whole test run
        if (stop.signal.aborted || runs === 200) break;
    }
    expect(stop.signal.aborted).toBe(true);
    expect(discord.errors).toEqual([]);
});

test('an abort stops a loop over setInterval() even if its body is slow', async ({ discord }) => {
    const stop = new AbortController();
    let runs = 0;
    const counting = (async () => {
        for await (const tick of every(MINUTE_MS, 'tick', { signal: stop.signal })) {
            expect(tick).toBe('tick');
            runs += 1;
            if (runs === 2) stop.abort();
            else if (runs === 5) return;
            await sleep(1.5 * MINUTE_MS);
        }
    })();
    const stopped = expect(counting).rejects.toMatchObject({ name: 'AbortError' });

    await discord.advance(10 * MINUTE_MS);

    await stopped;
    expect(runs).toBe(2);
});

test('promisify() works with setTimeout()', async ({ discord }) => {
    const waited = Promise.all([
        promisify(setTimeout)(MINUTE_MS, 'global'),
        promisify(timers.setTimeout)(MINUTE_MS, 'module')
    ]);
    await discord.advance(MINUTE_MS);
    await expect(waited).resolves.toEqual(['global', 'module']);
});

test('a timer has the same methods as in production', async ({ discord }) => {
    const ran = vi.fn();
    const timer = setTimeout(ran, MINUTE_MS);
    expect(timer.hasRef()).toBe(true);
    expect(timer.unref().hasRef()).toBe(false);
    expect(timer.ref().hasRef()).toBe(true);

    await discord.advance(MINUTE_MS / 2);
    timer.refresh();
    await discord.advance(MINUTE_MS / 2 + 1000);
    expect(ran).not.toHaveBeenCalled();
    await discord.advance(MINUTE_MS / 2);
    expect(ran).toHaveBeenCalledOnce();

    clearTimeout(timer.refresh());
    setTimeout(ran, MINUTE_MS).close();
    setInterval(ran, MINUTE_MS)[Symbol.dispose]();
    await discord.advance(2 * MINUTE_MS);
    expect(ran).toHaveBeenCalledOnce();

    timer.refresh();
    await discord.advance(2 * MINUTE_MS);
    // in workerd, refresh() restarts a cleared timer
    expect(ran).toHaveBeenCalledTimes(scheduler ? 2 : 1);
});

test('advance() runs timers from node:timers', async ({ discord }) => {
    const ran: string[] = [];
    timers.setTimeout(() => ran.push('timeout'), MINUTE_MS);
    const interval = timers.setInterval(() => ran.push('interval'), MINUTE_MS);

    await discord.advance(MINUTE_MS);
    timers.clearInterval(interval);
    await discord.advance(MINUTE_MS);

    expect(ran).toEqual(['timeout', 'interval']);
});

test.runIf(scheduler)('advance() ends a scheduler.wait() on Workers', async ({ discord }) => {
    const waited = scheduler?.wait(MINUTE_MS);
    await discord.advance(MINUTE_MS);
    await expect(waited).resolves.toBeUndefined();

    const signal = AbortSignal.abort('undo');
    await expect(scheduler?.wait(MINUTE_MS, { signal })).rejects.toBe('undo');
    await expect(timersPromises.scheduler.wait(MINUTE_MS, { signal })).rejects.toBe('undo');

    class Undo extends Error {}
    const stop = new AbortController();
    // workerd rejects with a copy of the reason if the abort comes during the wait
    const undone = expect(scheduler?.wait(MINUTE_MS, stop)).rejects.toSatisfy(
        (error) => Error.isError(error) && !(error instanceof Undo) && error.message === 'undone'
    );
    stop.abort(new Undo('undone'));
    await undone;
});

test.skipIf(scheduler)('an aborted scheduler.wait() on Node throws an AbortError', async () => {
    const aborted = timersPromises.scheduler.wait(MINUTE_MS, { signal: AbortSignal.abort('undo') });
    await expect(aborted).rejects.toMatchObject({ name: 'AbortError', code: 'ABORT_ERR', cause: 'undo' });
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
