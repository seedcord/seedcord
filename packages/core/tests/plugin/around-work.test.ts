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
    it("runs a plugin's work inside another plugin's hook", async () => {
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
        expect(events[0]).toEqual({ plugin: 'worker', name: 'job', attributes: { key: 'unban' } });
        expect(settled).toEqual(['resolved', 'rejected']);
    });

    it('rejects with the work error when the work throws synchronously and the hook breaks after next()', async () => {
        const host = new TestPluginHost();
        host.attach(
            'tracing',
            class extends Plugin {
                public override async aroundWork(_event: WorkEvent, next: () => Promise<unknown>): Promise<void> {
                    await next().catch(() => undefined);
                    throw new Error('span end broke');
                }
            }
        );
        const { worker } = host.attach('worker', Worker);

        const failed = worker.run({}, () => {
            throw new Error('task broke');
        });

        await expect(failed).rejects.toThrow('task broke');
    });

    it("throws for a plugin that attach() didn't build", () => {
        const host = new TestPluginHost();

        expect(() => new Worker(host).run({}, () => Promise.resolve())).toThrow(
            expect.objectContaining({ code: SeedcordErrorCode.CorePluginOutsideAttach })
        );
    });
});
