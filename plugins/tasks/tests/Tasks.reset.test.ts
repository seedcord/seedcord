import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { Spaced } from '#tests/fixtures/every/Spaced';
import { Capped } from '#tests/fixtures/limited/Capped';
import { Idle } from '#tests/fixtures/tasks/Idle';
import { Tick } from '#tests/fixtures/tasks/Tick';
import { start } from '#tests/utils/host';

const fixtures = path.resolve(import.meta.dirname, 'fixtures');
const SECOND_MS = 1000;

describe('Tasks.reset', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2030-01-15T12:00:00Z'));
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('runs a task again after it used up its maxRuns', async () => {
        await using booted = await start({ path: path.join(fixtures, 'limited') });
        const { host, tasks } = booted;
        await vi.advanceTimersByTimeAsync(SECOND_MS * 3);
        expect(host.runs).toHaveLength(2);

        tasks.reset(Capped);
        expect(tasks.crons()[0]).toMatchObject({ active: true, previousRun: null });
        await vi.advanceTimersByTimeAsync(SECOND_MS * 3);
        expect(host.runs).toHaveLength(4);
    });

    it('puts a task back on its paused option', async () => {
        await using booted = await start({ path: path.join(fixtures, 'tasks') });
        const { tasks } = booted;
        tasks.pause(Tick);
        tasks.resume(Idle);

        tasks.reset(Tick);
        tasks.reset(Idle);

        expect(tasks.nextRun(Tick)).toEqual(new Date(Date.now() + SECOND_MS));
        expect(tasks.nextRun(Idle)).toBeNull();
    });

    it('clears the wait that the every option sets', async () => {
        await using booted = await start({ path: path.join(fixtures, 'every'), timezone: 'UTC' });
        const { host, tasks } = booted;
        await vi.advanceTimersByTimeAsync(SECOND_MS * 15);
        expect(host.runs).toHaveLength(1);

        tasks.reset(Spaced);
        await vi.advanceTimersByTimeAsync(SECOND_MS);
        expect(host.runs).toHaveLength(2);
    });
});
