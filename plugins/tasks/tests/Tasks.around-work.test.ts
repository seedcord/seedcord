import path from 'node:path';

import { Plugin } from '@seedcord/core/plugin';
import { describe, expect, it, vi } from 'vite-plus/test';

import { Boom } from '#tests/fixtures/jobs/Boom';
import { Tick } from '#tests/fixtures/tasks/Tick';
import { boot, captureLogs } from '#tests/utils/host';

import type { TasksOptions } from '#src/types/Tasks';
import type { WorkEvent } from '@seedcord/core/plugin';

const options: TasksOptions = { path: path.resolve(import.meta.dirname, 'fixtures/tasks') };

describe('Tasks under aroundWork', () => {
    it("runs each task inside a plugin's aroundWork hook", async () => {
        await using booted = await boot(options);
        const { host, tasks } = booted;
        const seen: { event: WorkEvent; runsBefore: number; runsAfter: number }[] = [];
        host.attach(
            'traced',
            class extends Plugin {
                public override async aroundWork(event: WorkEvent, next: () => Promise<unknown>): Promise<void> {
                    const runsBefore = host.runs.length;
                    await next();
                    seen.push({ event, runsBefore, runsAfter: host.runs.length });
                }
            }
        );

        await tasks.trigger(Tick);

        expect(seen).toEqual([
            {
                event: { plugin: 'tasks', name: 'task', attributes: { key: 'Tick', trigger: 'manual' } },
                runsBefore: 0,
                runsAfter: 1
            }
        ]);
    });

    it("fails the run and hands onError() the hook's error when the hook throws before next()", async () => {
        using _logs = captureLogs();
        await using booted = await boot({ path: path.resolve(import.meta.dirname, 'fixtures/jobs') });
        const { host, tasks } = booted;
        const ran = vi.fn();
        host.bus.on('taskRan', ran);
        host.attach(
            'broken',
            class extends Plugin {
                public override aroundWork(): Promise<void> {
                    throw new Error('tracer exploded');
                }
            }
        );

        await tasks.trigger(Boom);

        expect(host.runs).toEqual([
            { task: 'onError', trigger: 'manual', data: expect.stringContaining('tracer exploded') as string }
        ]);
        expect(ran).toHaveBeenCalledWith(expect.objectContaining({ key: 'Boom', outcome: 'failed' }));
    });
});
