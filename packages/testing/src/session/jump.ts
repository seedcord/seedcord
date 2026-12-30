import { paint } from '@seedcord/errors';
import { vi } from 'vitest';

import { setupProblem } from '#src/setupProblem';

import { TestClock } from './TestClock';

const { setTimeout: realSetTimeout, clearTimeout: realClearTimeout } = TestClock.shared.real;
// setTimeout runs after 1ms when its delay is longer than this
const LONGEST_DELAY_MS = 2 ** 31 - 1;

// stops at each timer because vi.advanceTimersByTimeAsync() doesn't wait for a query that the timer starts
export async function jump(ms: number, limitMs: number, untilAsleep: () => Promise<void>): Promise<void> {
    const from = Date.now();
    let left = ms;
    // the clock also ticks while the bot works. a query between two sleeps makes the second sleep end later
    let workedMs = 0;
    let timers = 0;
    let isTooSlow = false;
    const limit = realSetTimeout(() => (isTooSlow = true), Math.min(limitMs, LONGEST_DELAY_MS));
    const setNext = (): void => {
        const step = Math.min(left, LONGEST_DELAY_MS);
        setTimeout(() => {
            left -= step;
            if (left > 0) setNext();
        }, step);
    };
    const isMoving = (): boolean => left > 0 && !isTooSlow;
    if (isMoving()) setNext();
    while (isMoving()) {
        // don't use the Async version here because it waits first. this jump's own timer can run during that wait. the
        // next timer could then be a day away
        vi.advanceTimersToNextTimer();
        timers += 1;
        const woken = Date.now();
        await untilAsleep();
        workedMs += Date.now() - woken;
    }
    realClearTimeout(limit);
    if (left > 0) {
        throw setupProblem(
            `discord.advance() only moved the clock ${String(Math.floor(((Date.now() - from) / ms) * 100))}% of the way in ${(limitMs / 1000).toFixed(1)} seconds because it ran ${String(timers)} timers on the way. If your bot has a cron task, it sets one every 30 seconds. Give the test a longer ${paint.bold('timeout')}, or skip less time.`
        );
    }
    // 0 still runs any timer that is due now
    await vi.advanceTimersByTimeAsync(Math.max(0, from + ms + workedMs - Date.now()));
}
