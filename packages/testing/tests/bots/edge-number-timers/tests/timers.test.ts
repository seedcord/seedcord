import timers from 'node:timers';
import { promisify } from 'node:util';

import { test } from '@seedcord/testing';
import { expect, vi } from 'vitest';

const MINUTE_MS = 60 * 1000;

test('a global timer is a number, and node:timers still returns an object', async ({ discord }) => {
    const ran = vi.fn();
    expect(setTimeout(ran, MINUTE_MS)).toBeTypeOf('number');
    const interval = setInterval(ran, MINUTE_MS);
    expect(interval).toBeTypeOf('number');
    clearInterval(interval);
    expect(timers.setTimeout(ran, MINUTE_MS).unref().hasRef()).toBe(false);

    await discord.advance(MINUTE_MS);

    expect(ran).toHaveBeenCalledTimes(2);
});

test('code that needs a timer object throws an error, like in production', async ({ discord }) => {
    expect(() => setTimeout(() => undefined, 1).unref()).toThrow('unref is not a function');
    await expect(promisify(setTimeout)(1)).rejects.toThrow();

    const waited = promisify(timers.setTimeout)(MINUTE_MS, 'done');
    await discord.advance(MINUTE_MS);
    await expect(waited).resolves.toBe('done');
});
