import { AsyncLocalStorage } from 'node:async_hooks';
import { setTimeout } from 'node:timers/promises';

import { SeedcordErrorCode } from '@seedcord/errors';
import { describe, expect, it } from 'vite-plus/test';

import { MemoryDriver } from '#src/kv/MemoryDriver';
import { Plugin } from '#src/plugin/Plugin';
import { requestScope } from '#src/requestScope';
import { memoryWith } from '#tests/utils/memoryWith';
import { TestPluginHost } from '#tests/utils/TestPluginHost';

import type { CoreBase } from '#interfaces/CoreBase';
import type { KvEvent } from '#src/kv/KvEvent';
import type { Config } from '@seedcord/types';

const trace = new AsyncLocalStorage<string>();

function tracing(events: KvEvent[], outcomes: unknown[]): new (host: CoreBase) => Plugin {
    return class extends Plugin {
        public override async aroundKv(event: KvEvent, next: () => Promise<unknown>): Promise<void> {
            events.push(event);
            await trace.run(event.operation, () =>
                next().then(
                    () => outcomes.push('ok'),
                    (error: unknown) => outcomes.push(error)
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
        const outcomes: unknown[] = [];
        host.attach('traced', tracing([], outcomes));

        const caught = await host.kv
            .collection<number>('count')
            .set('a', 1)
            .catch((error: unknown) => error);

        expect(caught).toMatchObject({ code: SeedcordErrorCode.CoreKvDriverFailed });
        expect(outcomes).toHaveLength(1);
        expect(outcomes[0]).toBe(caught);
    });

    it('lets the hook read the key that the wrapped write is changing', async () => {
        const host = new TestPluginHost();
        const counts = host.kv.collection<number>('count');
        const reads: (number | undefined)[] = [];
        host.attach(
            'audit',
            class extends Plugin {
                public override async aroundKv(event: KvEvent, next: () => Promise<unknown>): Promise<void> {
                    if (event.operation !== 'write') return next().then(() => undefined);
                    reads.push(await counts.get('a'));
                    await next();
                    reads.push(await counts.get('a'));
                }
            }
        );

        await counts.set('a', 1);
        await counts.set('a', 2);

        expect(reads).toEqual([undefined, 1, 1, 2]);
    });

    it('keeps both changes when the hook updates the wrapped key twice at once', async () => {
        using records = new MemoryDriver();
        // only the queue keeps the two updates from overwriting each other here because setIf() always passes without versions
        const plain: NonNullable<Config['kv']> = {
            get: (key) => records.get(key),
            set: (key, value, ttlMs) => records.set(key, value, ttlMs),
            delete: (key) => records.delete(key),
            entries: (prefix) => records.entries(prefix),
            [Symbol.asyncDispose]: () => Promise.resolve()
        };
        const host = new TestPluginHost('gateway', 'server', plain);
        const counts = host.kv.collection<number>('count');
        host.attach(
            'audit',
            class extends Plugin {
                public override async aroundKv(event: KvEvent, next: () => Promise<unknown>): Promise<void> {
                    await next();
                    if (event.operation !== 'write') return;
                    const bump = async (): Promise<number> => counts.update('a', (n) => (n ?? 0) + 1);
                    await Promise.all([bump(), bump()]);
                }
            }
        );

        await counts.set('a', 1);

        expect(await counts.get('a')).toBe(3);
    });

    it('keeps the request open for a write that the handler started without awaiting it', async () => {
        const host = new TestPluginHost();
        const counts = host.kv.collection<number>('count');
        host.attach(
            'slow',
            class extends Plugin {
                public override async aroundKv(_event: KvEvent, next: () => Promise<unknown>): Promise<void> {
                    await setTimeout(5);
                    await next();
                }
            }
        );
        const kept: Promise<unknown>[] = [];

        requestScope.run({ waitUntil: (work) => void kept.push(work) }, () => void counts.set('a', 1));
        await Promise.all(kept);

        expect(await host.kv.driver.get('app:count:a')).toBeDefined();
    });

    it('lets the hook write the key that a get() is reading', async () => {
        const host = new TestPluginHost();
        const counts = host.kv.collection<number>('count');
        host.attach(
            'seeder',
            class extends Plugin {
                public override async aroundKv(event: KvEvent, next: () => Promise<unknown>): Promise<void> {
                    if (event.operation === 'read') await counts.set('a', 5);
                    await next();
                }
            }
        );

        expect(await counts.get('a')).toBe(5);
    });
});
