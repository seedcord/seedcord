import { AsyncLocalStorage } from 'node:async_hooks';

import { SeedcordErrorCode } from '@seedcord/errors';
import { describe, expect, it } from 'vite-plus/test';

import { Plugin } from '#src/plugin/Plugin';
import { TestPluginHost } from '#tests/utils/TestPluginHost';

import type { WorkAttributes, WorkEvent } from '#src/plugin/WorkEvent';

const trace = new AsyncLocalStorage<string>();

class Worker extends Plugin {
    public run<Result>(attributes: WorkAttributes, work: () => Promise<Result>): Promise<Result> {
        return this.around('job', attributes, work);
    }
}

describe('aroundWork', () => {
    it("runs a plugin's work inside every attached plugin's hook", async () => {
        const events: WorkEvent[] = [];
        const settled: string[] = [];
        const host = new TestPluginHost();
        host.attach(
            'traced',
            class extends Plugin {
                public override async aroundWork(event: WorkEvent, next: () => Promise<unknown>): Promise<void> {
                    events.push(event);
                    await trace.run('work', next).then(
                        () => settled.push('resolved'),
                        () => settled.push('rejected')
                    );
                }
            }
        );
        const { worker } = host.attach('worker', Worker);

        const result = await worker.run({ key: 'unban' }, () => Promise.resolve(trace.getStore()));
        const failed = worker.run({}, () => Promise.reject(new Error('task broke')));

        expect(result).toBe('work');
        await expect(failed).rejects.toThrow('task broke');
        expect(events[0]).toEqual({ plugin: 'Worker', name: 'job', attributes: { key: 'unban' } });
        expect(settled).toEqual(['resolved', 'rejected']);
    });

    it("doesn't run the work when a hook throws before next()", async () => {
        let ran = false;
        const host = new TestPluginHost();
        host.attach(
            'broken',
            class extends Plugin {
                public override aroundWork(): Promise<void> {
                    throw new Error('tracer exploded');
                }
            }
        );
        const { worker } = host.attach('worker', Worker);

        const run = worker.run({}, () => {
            ran = true;
            return Promise.resolve();
        });

        await expect(run).rejects.toMatchObject({ code: SeedcordErrorCode.CorePluginAroundThrew });
        expect(ran).toBe(false);
    });
});
