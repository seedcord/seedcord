import timers from 'node:timers';
import { promisify } from 'node:util';

import { afterEach, describe, expect, test, vi } from 'vitest';

import { TestClock } from '#src/session/TestClock';

const HOUR_MS = 60 * 60 * 1000;

const clock = new TestClock();
clock.install();
// a library makes copies like these when it loads
const copies = { global: setTimeout, 'node:timers': timers.setTimeout };
const sleep = promisify(setTimeout);

afterEach(() => void vi.useRealTimers());

describe.each(['one test', 'the next test'])('in %s', () => {
    test.for(Object.entries(copies))('a copy of setTimeout from %s runs on the fake clock', async ([, copy]) => {
        clock.startFaking();
        const ran = vi.fn();
        copy(ran, HOUR_MS);
        await vi.advanceTimersByTimeAsync(HOUR_MS);
        expect(ran).toHaveBeenCalledOnce();
    });

    test('a promisified copy of setTimeout runs on the fake clock', async () => {
        clock.startFaking();
        const slept = sleep(HOUR_MS, 'done');
        await vi.advanceTimersByTimeAsync(HOUR_MS);
        await expect(slept).resolves.toBe('done');
    });

    test('a copy runs on the real clock after the test', async () => {
        clock.startFaking();
        vi.useRealTimers();
        await expect(sleep(1, 'done')).resolves.toBe('done');
    });
});
