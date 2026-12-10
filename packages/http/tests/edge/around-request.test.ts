import { AsyncLocalStorage } from 'node:async_hooks';

import { Plugin } from '@seedcord/core/plugin';
import { describe, expect, it } from 'vite-plus/test';

import { EdgeBot, edgeConfig, signedEnv } from '#tests/helpers/edgeBot';
import { capturingCtx } from '#tests/helpers/interactions';

import type { RequestEvent, RequestResponse } from '@seedcord/core/plugin';

describe('aroundRequest in workerd', () => {
    it("reads the value that the hook set inside a plugin's route after a timer", async () => {
        const trace = new AsyncLocalStorage<string>();
        let seen: string | undefined;
        let status: number | undefined;
        class Tracing extends Plugin {
            public override async aroundRequest(
                event: RequestEvent,
                next: () => Promise<RequestResponse>
            ): Promise<void> {
                const response = await trace.run(new URL(event.request.url).pathname, next);
                status = response.status;
            }
        }
        class Status extends Plugin {
            public override async fetch(): Promise<Response> {
                // the timer resumes the route in a later turn of workerd's event loop
                await new Promise((resolve) => setTimeout(resolve, 1));
                seen = trace.getStore();
                return Response.json({ ok: true });
            }
        }
        using _signer = await signedEnv();
        const ctx = capturingCtx();

        using bot = new EdgeBot(edgeConfig()).attach('tracing', Tracing).attach('status', Status);
        const response = await bot.fetch(new Request('https://bot.test/status'), undefined, ctx);
        await ctx.settled();

        expect(response.status).toBe(200);
        expect(seen).toBe('/status');
        expect(status).toBe(200);
    });
});
