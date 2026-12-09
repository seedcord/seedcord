import { AsyncLocalStorage } from 'node:async_hooks';

import { Plugin } from '@seedcord/core/plugin';
import { describe, expect, it } from 'vite-plus/test';

import { EdgeBot, edgeConfig, signedEnv } from '#tests/helpers/edgeBot';
import { capturingCtx } from '#tests/helpers/interactions';

import type { WorkEvent } from '@seedcord/core/plugin';

describe('aroundWork in workerd', () => {
    it("reads the value that the hook set inside a plugin's work after a timer", async () => {
        const trace = new AsyncLocalStorage<string>();
        let seen: string | undefined;
        class Tracing extends Plugin {
            public override async aroundWork(event: WorkEvent, next: () => Promise<unknown>): Promise<void> {
                await trace.run(event.name, next);
            }
        }
        class Sync extends Plugin {
            public override async fetch(): Promise<Response> {
                await this.around('sync', {}, async () => {
                    // the timer callback runs in a later turn of workerd's event loop
                    await new Promise((resolve) => setTimeout(resolve, 1));
                    seen = trace.getStore();
                });
                return new Response(null, { status: 204 });
            }
        }
        using _signer = await signedEnv();
        const ctx = capturingCtx();

        using bot = new EdgeBot(edgeConfig()).attach('tracing', Tracing).attach('sync', Sync);
        await bot.fetch(new Request('https://bot.test/sync'), undefined, ctx);
        await ctx.settled();

        expect(seen).toBe('sync');
    });
});
