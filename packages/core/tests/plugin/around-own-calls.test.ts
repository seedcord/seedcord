import { describe, expect, it } from 'vite-plus/test';

import { Plugin } from '#src/plugin/Plugin';
import { TestPluginHost } from '#tests/utils/TestPluginHost';

import type { CoreBase } from '#interfaces/CoreBase';
import type { KvEvent } from '#src/kv/KvEvent';

// its write to kv would run its own aroundKv again without end if seedcord didn't skip it
function counting(seen: string[], name: string): new (host: CoreBase) => Plugin {
    return class extends Plugin {
        private readonly counts = this.kv.collection<number>('counts');

        public override async aroundKv(event: KvEvent, next: () => Promise<unknown>): Promise<void> {
            seen.push(`${name} ${event.key}`);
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
