import { AsyncLocalStorage } from 'node:async_hooks';

import { InteractionKind } from '@seedcord/core';
import { storeInteractionRoute } from '@seedcord/core/internal';
import { Plugin } from '@seedcord/core/plugin';
import { describe, expect, it } from 'vite-plus/test';

import { SlashHandler } from '#handlers/interaction/SlashHandler';
import { BUILT_ROOT, registerBuiltFiles } from '#tests/helpers/builtFiles';
import { signedRequest } from '#tests/helpers/ed25519';
import { EdgeBot, edgeConfig, signedEnv } from '#tests/helpers/edgeBot';
import { capturingCtx, slashPayload } from '#tests/helpers/interactions';

import type { KvEvent } from '@seedcord/core/plugin';

describe('aroundKv in workerd', () => {
    it('reads the value that the hook set inside the driver after a timer', async () => {
        const trace = new AsyncLocalStorage<string>();
        let seen: string | undefined;
        class Tracing extends Plugin {
            public override async aroundKv(event: KvEvent, next: () => Promise<unknown>): Promise<void> {
                await trace.run(event.key, next);
            }
        }
        class Saves extends SlashHandler<never> {
            public async execute(): Promise<void> {
                await this.core.kv.collection<number>('count').set('a', 1);
            }
        }
        const driver: NonNullable<ReturnType<typeof edgeConfig>['kv']> = {
            get: () => undefined,
            set: async () => {
                // the timer resumes the call in a later turn of workerd's event loop
                await new Promise((resolve) => setTimeout(resolve, 1));
                seen = trace.getStore();
            },
            delete: () => undefined,
            entries: () => [],
            [Symbol.asyncDispose]: () => Promise.resolve()
        };
        storeInteractionRoute(InteractionKind.Slash, 'saves', Saves);
        using _files = registerBuiltFiles({ '/handlers/Saves.ts': { Saves } });
        using signer = await signedEnv();
        const ctx = capturingCtx();

        using bot = new EdgeBot({ ...edgeConfig({ handlers: `${BUILT_ROOT}/handlers` }), kv: driver }).attach(
            'tracing',
            Tracing
        );
        await bot.fetch(await signedRequest(signer, JSON.stringify(slashPayload('saves'))), undefined, ctx);
        await ctx.settled();

        expect(seen).toBe('app:count:a');
    });

    it("skips the hook for a kv call from the hook's own code", async () => {
        const seen: string[] = [];
        class Counter extends Plugin {
            private readonly counts = this.kv.collection<number>('counts');

            public override async aroundKv(event: KvEvent, next: () => Promise<unknown>): Promise<void> {
                seen.push(event.key);
                await this.counts.set(event.operation, 1);
                await next();
            }
        }
        class Saves extends Plugin {
            public override async fetch(): Promise<Response> {
                await this.core.kv.collection<number>('count').set('a', 1);
                return new Response(null, { status: 204 });
            }
        }
        using _signer = await signedEnv();
        const ctx = capturingCtx();

        using bot = new EdgeBot(edgeConfig()).attach('counter', Counter).attach('saves', Saves);
        const response = await bot.fetch(new Request('https://bot.test/save'), undefined, ctx);
        await ctx.settled();

        expect(response.status).toBe(204);
        expect(seen).toEqual(['app:count:a']);
    });
});
