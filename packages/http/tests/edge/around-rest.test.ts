import { AsyncLocalStorage } from 'node:async_hooks';

import { REST, RequestMethod } from '@discordjs/rest';
import { InteractionKind } from '@seedcord/core';
import { storeInteractionRoute } from '@seedcord/core/internal';
import { Plugin } from '@seedcord/core/plugin';
import { describe, expect, it, vi } from 'vite-plus/test';

import { SlashHandler } from '#handlers/interaction/SlashHandler';
import { BUILT_ROOT, registerBuiltFiles } from '#tests/helpers/builtFiles';
import { signedRequest } from '#tests/helpers/ed25519';
import { EdgeBot, edgeConfig, signedEnv } from '#tests/helpers/edgeBot';
import { capturingCtx, slashPayload } from '#tests/helpers/interactions';

import type { RestEvent, RestResponse } from '@seedcord/core/plugin';

describe('aroundRest in workerd', () => {
    it('reads the value that the hook set inside the per-request REST client after a timer', async () => {
        const trace = new AsyncLocalStorage<string>();
        let seen: string | undefined;
        class Tracing extends Plugin {
            public override async aroundRest(event: RestEvent, next: () => Promise<RestResponse>): Promise<void> {
                await trace.run(event.route, next);
            }
        }
        class CallsRest extends SlashHandler<never> {
            public async execute(): Promise<void> {
                // calls queueRequest because the fake REST in tests/setup.ts answers get() without it
                await this.core.rest.queueRequest({ method: RequestMethod.Get, fullRoute: '/users/@me' });
            }
        }
        using _queue = vi.spyOn(REST.prototype, 'queueRequest').mockImplementation(async () => {
            // the timer resumes the call in a later turn of workerd's event loop
            await new Promise((resolve) => setTimeout(resolve, 1));
            seen = trace.getStore();
            return Response.json({});
        });
        storeInteractionRoute(InteractionKind.Slash, 'rest', CallsRest);
        using _files = registerBuiltFiles({ '/handlers/CallsRest.ts': { CallsRest } });
        using signer = await signedEnv();
        const ctx = capturingCtx();

        using bot = new EdgeBot(edgeConfig({ handlers: `${BUILT_ROOT}/handlers` })).attach('tracing', Tracing);
        await bot.fetch(await signedRequest(signer, JSON.stringify(slashPayload('rest'))), undefined, ctx);
        await ctx.settled();

        expect(seen).toBe('/users/@me');
    });
});
