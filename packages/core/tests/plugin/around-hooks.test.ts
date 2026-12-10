import { setTimeout } from 'node:timers/promises';

import { SeedcordErrorCode } from '@seedcord/errors';
import { describe, expect, it } from 'vite-plus/test';

import { Plugin } from '#src/plugin/Plugin';
import { memoryWith } from '#tests/utils/memoryWith';
import { TestPluginHost } from '#tests/utils/TestPluginHost';

import type { CoreBase } from '#interfaces/CoreBase';
import type { KvEvent } from '#src/kv/KvEvent';
import type { SubscriptionData } from '#subscribers/types/Subscriptions';

// these use aroundKv because every hook runs through the same runAround()

function counting(seen: string[], name: string): new (host: CoreBase) => Plugin {
    return class extends Plugin {
        private readonly counts = this.kv.collection<number>('counts');

        public override async aroundKv(event: KvEvent, next: () => Promise<unknown>): Promise<void> {
            seen.push(`${name} ${event.key}`);
            // without the skip, this write calls this aroundKv again forever
            await this.counts.set(event.operation, 1);
            await next();
        }
    };
}

class Watcher extends Plugin {
    public readonly seen: string[] = [];

    public override async aroundKv(event: KvEvent, next: () => Promise<unknown>): Promise<void> {
        this.seen.push(event.key);
        await next();
    }
}

function hostWithWrites(): { host: TestPluginHost; writes: string[] } & Disposable {
    const writes: string[] = [];
    const driver = memoryWith((records) => ({
        set: (key, value, ttlMs) => {
            writes.push(key);
            return records.set(key, value, ttlMs);
        }
    }));
    return {
        host: new TestPluginHost('gateway', 'server', driver),
        writes,
        [Symbol.dispose]: () => driver[Symbol.dispose]()
    };
}

function reports(host: TestPluginHost): SubscriptionData<'unknownException'>[] {
    const reported: SubscriptionData<'unknownException'>[] = [];
    host.bus.on('unknownException', (data) => reported.push(data));
    return reported;
}

describe('a broken hook', () => {
    it('fails the call without running it when it throws before next()', async () => {
        using setup = hostWithWrites();
        setup.host.attach(
            'broken',
            class extends Plugin {
                public override aroundKv(): Promise<void> {
                    throw new Error('tracer exploded');
                }
            }
        );

        const failed = setup.host.kv.collection<number>('count').set('a', 1);

        await expect(failed).rejects.toMatchObject({ code: SeedcordErrorCode.CorePluginAroundThrew });
        expect(setup.writes).toEqual([]);
    });

    it('keeps the result and reports the hook once when it throws after next()', async () => {
        using setup = hostWithWrites();
        const reported = reports(setup.host);
        const errors = setup.host.kv.collection<string>('errors');
        // the listener stops at 5 reports because a broken runner reports again each time it saves one
        setup.host.bus.on('unknownException', ({ uuid }) => {
            if (reported.length < 5) void errors.set(uuid, 'saved');
        });
        setup.host.attach(
            'late',
            class extends Plugin {
                public override async aroundKv(_event: KvEvent, next: () => Promise<unknown>): Promise<void> {
                    await next();
                    throw new Error('tracer exploded');
                }
            }
        );

        await setup.host.kv.collection<number>('count').set('a', 1);
        await setTimeout(20);

        expect(setup.writes).toEqual(['app:count:a', `app:errors:${reported[0]?.uuid}`]);
        expect(reported).toMatchObject([
            { origin: 'aroundKv', error: { code: SeedcordErrorCode.CorePluginAroundThrew } }
        ]);
    });

    it("doesn't run the call when the hook calls next() after it returned", async () => {
        using setup = hostWithWrites();
        let late: Promise<unknown> | undefined;
        setup.host.attach(
            'late',
            class extends Plugin {
                public override aroundKv(_event: KvEvent, next: () => Promise<unknown>): Promise<void> {
                    late = setTimeout(1).then(next);
                    return Promise.resolve();
                }
            }
        );

        const failed = setup.host.kv.collection<number>('count').set('a', 1);

        await expect(failed).rejects.toMatchObject({ code: SeedcordErrorCode.CorePluginAroundNext });
        await expect(late).rejects.toMatchObject({ code: SeedcordErrorCode.CorePluginAroundNext });
        expect(setup.writes).toEqual([]);
    });

    it("fails the outer work with the inner hook's error and doesn't report it", async () => {
        const host = new TestPluginHost();
        const reported = reports(host);
        class Worker extends Plugin {
            public override aroundKv(): Promise<void> {
                throw new Error('tracer exploded');
            }

            public override async aroundWork(_event: unknown, next: () => Promise<unknown>): Promise<void> {
                await next();
            }

            public run(): Promise<void> {
                return this.around('job', {}, () => this.kv.collection<number>('runs').set('last', 1));
            }
        }
        const { worker } = host.attach('worker', Worker);

        await expect(worker.run()).rejects.toMatchObject({ code: SeedcordErrorCode.CorePluginAroundThrew });
        expect(reported).toEqual([]);
    });
});

describe("a hook's own calls", () => {
    it("skip that plugin's hook and still run the other plugins' hooks", async () => {
        const seen: string[] = [];
        const host = new TestPluginHost();
        host.attach('counter', counting(seen, 'counter'));
        const { watcher } = host.attach('watcher', Watcher);

        await host.kv.collection<string>('profile').set('1', 'bio');

        expect(seen).toEqual(['counter app:profile:1']);
        expect(watcher.seen).toEqual(['plugins:counter:counts:write', 'app:profile:1']);
    });

    it('stop when two plugins wrap each other', async () => {
        const seen: string[] = [];
        const host = new TestPluginHost();
        host.attach('first', counting(seen, 'first'));
        host.attach('second', counting(seen, 'second'));

        await host.kv.collection<string>('profile').set('1', 'bio');

        expect(seen).toEqual([
            'first app:profile:1',
            'second plugins:first:counts:write',
            'second app:profile:1',
            'first plugins:second:counts:write'
        ]);
    });

    it('run through the hook again inside next()', async () => {
        class Worker extends Watcher {
            public override async aroundWork(_event: unknown, next: () => Promise<unknown>): Promise<void> {
                await next();
            }

            public run(): Promise<void> {
                return this.around('job', {}, () => this.kv.collection<number>('runs').set('last', 1));
            }
        }
        const host = new TestPluginHost();
        const { worker } = host.attach('worker', Worker);

        await worker.run();

        expect(worker.seen).toEqual(['plugins:worker:runs:last']);
    });
});
