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

import type { DispatchResult } from '@seedcord/core';
import type { DispatchEvent } from '@seedcord/core/plugin';

describe('aroundDispatch on the edge', () => {
    it('keeps the value that a hook sets after the handler awaits', async () => {
        const trace = new AsyncLocalStorage<string>();
        let seen: string | undefined;
        class Tracing extends Plugin {
            public override async aroundDispatch(
                event: DispatchEvent,
                next: () => Promise<DispatchResult>
            ): Promise<void> {
                await (event.phase === 'dispatch' ? trace.run('outer', next) : next());
            }
        }
        class Waits extends SlashHandler<never> {
            public async execute(): Promise<void> {
                // the timer resumes the handler in a later turn of workerd's event loop
                await new Promise((resolve) => setTimeout(resolve, 1));
                seen = trace.getStore();
            }
        }
        storeInteractionRoute(InteractionKind.Slash, 'waits', Waits);
        using _files = registerBuiltFiles({ '/handlers/Waits.ts': { Waits } });
        using signer = await signedEnv();
        const ctx = capturingCtx();

        using bot = new EdgeBot(edgeConfig({ handlers: `${BUILT_ROOT}/handlers` })).attach('tracing', Tracing);
        await bot.fetch(await signedRequest(signer, JSON.stringify(slashPayload('waits'))), undefined, ctx);
        await ctx.settled();

        expect(seen).toBe('outer');
    });
});
