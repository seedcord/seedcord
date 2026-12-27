import { writeFile } from 'node:fs/promises';
import path from 'node:path';

import { MemoryDriver } from '@seedcord/core';
import { SeedcordErrorCode } from '@seedcord/errors';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { Spaced } from '#tests/fixtures/every/Spaced';
import { Capped } from '#tests/fixtures/limited/Capped';
import { Idle } from '#tests/fixtures/tasks/Idle';
import { Slow } from '#tests/fixtures/tasks/Slow';
import { Tick } from '#tests/fixtures/tasks/Tick';
import { FakeDriver, boot, start } from '#tests/utils/host';
import { tempFolder } from '#tests/utils/tempFolder';
import { writeCronTask } from '#tests/utils/writeCronTask';

import type { TasksOptions } from '#src/types/Tasks';

const fixtures = path.resolve(import.meta.dirname, 'fixtures');
const taskFolder = path.join(fixtures, 'tasks');
const crons: TasksOptions = { path: taskFolder };

const every: TasksOptions = { path: path.join(fixtures, 'every'), timezone: 'UTC' };
const SECOND_MS = 1000;

describe('Cron jobs after a restart', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2030-01-15T12:00:00Z'));
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('keeps both pause and resume across a restart', async () => {
        using driver = new FakeDriver();
        {
            await using first = await start(crons, driver);
            first.tasks.pause(Tick);
            first.tasks.resume(Idle);
        }

        await using restarted = await start(crons, driver);
        await vi.advanceTimersByTimeAsync(SECOND_MS);
        expect(restarted.host.runs.filter(({ task }) => task === 'Tick')).toHaveLength(0);
        expect(restarted.host.runs.filter(({ task }) => task === 'Idle')).toHaveLength(1);
    });

    it('waits for a task to save a pause during shutdown', async () => {
        using driver = new FakeDriver();
        {
            await using bot = await start(crons, driver);
            const { host, tasks } = bot;
            host.hold();
            host.reenter = async () => {
                await host.gate;
                tasks.pause(Tick);
            };
            const release = driver.holdSets();
            const run = tasks.trigger(Slow);
            let disposed = false;
            const disposing = tasks.dispose().then(() => {
                disposed = true;
            });
            try {
                host.release();
                await run;
                await vi.advanceTimersByTimeAsync(0);
                expect(disposed).toBe(false);
            } finally {
                release();
                await disposing;
            }
        }
        await using restarted = await start(crons, driver);
        expect(restarted.tasks.nextRun(Tick)).toBeNull();
    });

    it('uses the decorator again with a fresh memory driver', async () => {
        {
            using driver = new MemoryDriver();
            await using first = await start(crons, driver);
            await vi.advanceTimersByTimeAsync(SECOND_MS);
            first.tasks.pause(Tick);
        }
        using fresh = new MemoryDriver();
        await using restarted = await start(crons, fresh);
        expect(restarted.tasks.crons().find(({ key }) => key === 'Tick')?.previousRun).toBeNull();
        await vi.advanceTimersByTimeAsync(SECOND_MS);
        expect(restarted.host.runs.filter(({ task }) => task === 'Tick')).toHaveLength(1);
    });

    it('keeps a pause and starts the runs over when the pattern changes', async () => {
        using driver = new FakeDriver();
        {
            await using first = await start(crons, driver);
            await vi.advanceTimersByTimeAsync(SECOND_MS);
            first.tasks.pause(Tick);
        }
        {
            await using _withoutTick = await boot({ path: path.join(fixtures, 'jobs') }, driver);
        }
        await using typo = await tempFolder('invalid-pattern');
        await writeCronTask(typo.path, 'Tick', '99 * * * * *');
        await expect(boot({ path: typo.path }, driver)).rejects.toThrow(
            expect.objectContaining({ code: SeedcordErrorCode.PluginTasksInvalidPattern })
        );
        {
            await using back = await start(crons, driver);
            expect(back.tasks.crons().find(({ key }) => key === 'Tick')).toMatchObject({
                active: false,
                previousRun: new Date()
            });
        }

        await using folder = await tempFolder('changed-pattern');
        await writeCronTask(folder.path, 'Tick', '*/5 * * * * *');
        {
            await using changed = await start({ path: folder.path }, driver);
            expect(changed.tasks.crons()).toMatchObject([{ active: false, previousRun: null }]);
        }
        await using original = await start(crons, driver);
        expect(original.tasks.crons().find(({ key }) => key === 'Tick')).toMatchObject({
            active: false,
            previousRun: null
        });
    });

    it.each(['pause', 'resume'] as const)(
        'keeps %s and the run history when seedcord dev reloads the file',
        async (control) => {
            using driver = new FakeDriver();
            await using folder = await tempFolder(control);
            const file = path.join(folder.path, 'tasks.ts');
            await writeFile(file, "export { Capped } from '#tests/fixtures/limited/Capped';");
            const lastRun = new Date(Date.now() + SECOND_MS);
            {
                await using bot = await start({ path: folder.path }, driver);
                await vi.advanceTimersByTimeAsync(SECOND_MS);
                if (control === 'resume') bot.tasks.pause(Capped);
                bot.tasks[control](Capped);
                await bot.tasks.onHmr({ file, type: 'update' });
                expect(bot.tasks.crons()[0]).toMatchObject({ previousRun: lastRun, active: control === 'resume' });
            }

            await using restarted = await start({ path: folder.path }, driver);
            expect(restarted.tasks.crons()[0]).toMatchObject({ previousRun: lastRun, active: control === 'resume' });
            if (control === 'pause') restarted.tasks.resume(Capped);
            await vi.advanceTimersByTimeAsync(2 * SECOND_MS);
            expect(restarted.host.runs).toHaveLength(1);
        }
    );

    it('keeps the last run and stops at the limit across restarts', async () => {
        using driver = new FakeDriver();
        const options = { path: path.join(fixtures, 'limited') };
        {
            await using _first = await start(options, driver);
            await vi.advanceTimersByTimeAsync(SECOND_MS);
        }
        {
            await using restarted = await start(options, driver);
            expect(restarted.tasks.crons()[0]?.previousRun).toEqual(new Date());
            await vi.advanceTimersByTimeAsync(3 * SECOND_MS);
            expect(restarted.host.runs.filter(({ task }) => task === 'Capped')).toHaveLength(1);
        }
        {
            await using exhausted = await start(options, driver);
            expect(exhausted.tasks.crons()[0]?.nextRun).toBeNull();
            await vi.advanceTimersByTimeAsync(SECOND_MS);
            expect(exhausted.host.runs).toEqual([]);

            exhausted.tasks.reset(Capped);
        }
        await using reset = await start(options, driver);
        expect(reset.tasks.crons()[0]?.previousRun).toBeNull();
        await vi.advanceTimersByTimeAsync(3 * SECOND_MS);
        expect(reset.host.runs).toHaveLength(2);
    });

    it('runs at the next match if the interval ends while the bot logs in', async () => {
        using driver = new FakeDriver();
        {
            await using _first = await start(every, driver);
            await vi.advanceTimersByTimeAsync(SECOND_MS);
        }
        await using restarted = await boot(every, driver);
        await vi.advanceTimersByTimeAsync(95 * SECOND_MS);
        restarted.tasks.ready();
        await vi.advanceTimersByTimeAsync(SECOND_MS);
        expect(restarted.host.runs).toHaveLength(1);
    });

    it('keeps the next match when the bot restarts right after resume', async () => {
        using driver = new FakeDriver();
        const lastRun = new Date(Date.now() + SECOND_MS);
        {
            await using first = await start(every, driver);
            await vi.advanceTimersByTimeAsync(SECOND_MS);
            first.tasks.pause(Spaced);
            await vi.advanceTimersByTimeAsync(15 * SECOND_MS);
            first.tasks.resume(Spaced);
        }

        await using restarted = await start(every, driver);
        expect(restarted.tasks.crons()[0]?.previousRun).toEqual(lastRun);
        await vi.advanceTimersByTimeAsync(SECOND_MS);
        expect(restarted.host.runs).toHaveLength(1);
        expect(restarted.tasks.nextRun(Spaced)).toEqual(new Date(Date.now() + 90 * SECOND_MS));
    });

    it.each([
        ['', false],
        [' when a task that is not paused gets resume() before ready()', true]
    ])('counts the rest of the interval from the last run after a restart%s', async (_, resumeEarly) => {
        using driver = new FakeDriver();
        {
            await using _first = await start(every, driver);
            await vi.advanceTimersByTimeAsync(SECOND_MS);
        }
        await vi.advanceTimersByTimeAsync(45 * SECOND_MS);
        await using restarted = await boot(every, driver);
        if (resumeEarly) restarted.tasks.resume(Spaced);
        const due = new Date(Date.now() + 45 * SECOND_MS);
        expect(restarted.tasks.nextRun(Spaced)).toEqual(due);
        restarted.tasks.ready();
        expect(restarted.tasks.nextRun(Spaced)).toEqual(due);
        await vi.advanceTimersByTimeAsync(44 * SECOND_MS);
        expect(restarted.host.runs).toEqual([]);
        await vi.advanceTimersByTimeAsync(SECOND_MS);
        expect(restarted.host.runs.filter(({ task }) => task === 'Spaced')).toHaveLength(1);
    });
});
