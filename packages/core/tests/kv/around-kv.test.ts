import { AsyncLocalStorage } from 'node:async_hooks';

import { SeedcordErrorCode } from '@seedcord/errors';
import { describe, expect, it } from 'vite-plus/test';

import { Plugin } from '#src/plugin/Plugin';
import { memoryWith } from '#tests/utils/memoryWith';
import { TestPluginHost } from '#tests/utils/TestPluginHost';

import type { CoreBase } from '#interfaces/CoreBase';
import type { KvEvent } from '#src/kv/KvEvent';

const trace = new AsyncLocalStorage<string>();

function tracing(events: KvEvent[], outcomes: string[]): new (host: CoreBase) => Plugin {
    return class extends Plugin {
        public override async aroundKv(event: KvEvent, next: () => Promise<unknown>): Promise<void> {
            events.push(event);
            await trace.run(event.operation, () =>
                next().then(
                    () => outcomes.push('ok'),
                    (error: unknown) => outcomes.push(Error.isError(error) ? error.message : 'unknown')
                )
            );
        }
    };
}

class Notes extends Plugin {
    public readonly notes = this.kv.collection<string>('note');
}

describe('aroundKv', () => {
    it('runs each driver call inside the hook with the operation, collection, and key', async () => {
        const seen: (string | undefined)[] = [];
        using driver = memoryWith((records) => ({
            get: (key) => {
                seen.push(trace.getStore());
                return records.get(key);
            }
        }));
        const host = new TestPluginHost('gateway', 'server', driver);
        const events: KvEvent[] = [];
        host.attach('traced', tracing(events, []));
        const notes = host.attach('notes', Notes).notes.notes;

        await host.kv.collection<number>('count').set('a', 1);
        await notes.get('first');

        expect(events).toEqual([
            { operation: 'write', collection: ['app', 'count'], key: 'app:count:a' },
            { operation: 'read', collection: ['plugins', 'notes', 'note'], key: 'plugins:notes:note:first' }
        ]);
        expect(seen).toEqual(['read']);
    });

    it('hands the hook the error of a failed driver call, and the caller gets the same error', async () => {
        using driver = memoryWith(() => ({
            set: () => Promise.reject(new Error('disk full'))
        }));
        const host = new TestPluginHost('gateway', 'server', driver);
        const outcomes: string[] = [];
        host.attach('traced', tracing([], outcomes));

        const failed = host.kv.collection<number>('count').set('a', 1);

        await expect(failed).rejects.toMatchObject({ code: SeedcordErrorCode.CoreKvDriverFailed });
        expect(outcomes).toEqual([expect.stringContaining('app:count:a')]);
    });

    it("doesn't call the driver when the hook throws before next()", async () => {
        const calls: string[] = [];
        using driver = memoryWith((records) => ({
            set: (key, value, ttlMs) => {
                calls.push(key);
                return records.set(key, value, ttlMs);
            }
        }));
        const host = new TestPluginHost('gateway', 'server', driver);
        host.attach(
            'broken',
            class extends Plugin {
                public override aroundKv(): Promise<void> {
                    throw new Error('tracer exploded');
                }
            }
        );

        const failed = host.kv.collection<number>('count').set('a', 1);

        await expect(failed).rejects.toMatchObject({ code: SeedcordErrorCode.CorePluginAroundThrew });
        expect(calls).toEqual([]);
    });
});
