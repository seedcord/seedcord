import 'reflect-metadata';

import { defineGate, InteractionKind, Notice } from '@seedcord/core';
import { GatedMetadataKey } from '@seedcord/core/internal';
import { HttpStatus } from '@seedcord/utils/internal/http';
import { beforeEach, describe, expect, it } from 'vite-plus/test';

import { AutocompleteHandler } from '#handlers/interaction/AutocompleteHandler';
import { restClients } from '#tests/helpers/restClients';

import { capturingCtx, readyEngine, routedHandler, signedRequest, type BotClasses } from './harness';

import type { HandlerConstructor } from '#handlers/constructors';
import type { RenderContext, ReplyResponse } from '@seedcord/types';

class TestNotice extends Notice {
    public constructor() {
        super('refused');
    }

    public override render(_ctx: RenderContext): ReplyResponse {
        return { components: [] };
    }
}

function autocompletePayload(name: string): object {
    return {
        type: 4,
        id: 'int-1',
        application_id: 'app-1',
        token: 'tok',
        user: { id: 'u-1', username: 'someone' },
        data: { type: 1, name, options: [{ type: 3, name: 'query', value: 'ap', focused: true }] }
    };
}

function completes(handler: HandlerConstructor, name: string): BotClasses {
    return routedHandler(InteractionKind.Autocomplete, name, handler);
}

interface CallbackCall {
    route: string;
    body: { type: number; data: { choices: { name: string; value: string }[] } };
}

function firstPost(): CallbackCall {
    const [route, options] = restClients()[0]?.post.mock.calls[0] as [string, { body: CallbackCall['body'] }];
    return { route, body: options.body };
}

beforeEach(() => {
    restClients().length = 0;
});

describe('autocomplete dispatch', () => {
    it('routes a signed autocomplete request to its handler, whose respond posts a type 8', async () => {
        class Search extends AutocompleteHandler<never> {
            async execute(): Promise<void> {
                await this.respond([{ name: 'apple', value: 'apple' }]);
            }
        }
        using engine = await readyEngine(completes(Search, 'search'));
        const { signer, handle } = engine;
        const ctx = capturingCtx();

        const response = await handle(await signedRequest(signer, autocompletePayload('search')), ctx);
        await ctx.settled();

        expect(response.status).toBe(HttpStatus.Accepted);
        const { route, body } = firstPost();
        expect(route).toBe('/interactions/int-1/tok/callback');
        expect(body.type).toBe(8);
        expect(body.data.choices).toEqual([{ name: 'apple', value: 'apple' }]);
    });

    it('skips gate metadata on an autocomplete handler and runs execute', async () => {
        let didExecute = false;
        class Search extends AutocompleteHandler<never> {
            async execute(): Promise<void> {
                didExecute = true;
                await this.respond([{ name: 'apple', value: 'apple' }]);
            }
        }
        const refuse = defineGate('refuse', () => {
            throw new TestNotice();
        });
        // @Gated rejects a gate on an autocomplete handler at compile time. writing the metadata skips that check.
        Reflect.defineMetadata(GatedMetadataKey, [refuse], Search);
        using engine = await readyEngine(completes(Search, 'search'));
        const { signer, handle } = engine;
        const ctx = capturingCtx();

        const response = await handle(await signedRequest(signer, autocompletePayload('search')), ctx);
        await ctx.settled();

        expect(response.status).toBe(HttpStatus.Accepted);
        expect(didExecute).toBe(true);
        const { body } = firstPost();
        expect(body.type).toBe(8);
        expect(body.data.choices).toEqual([{ name: 'apple', value: 'apple' }]);
    });
});
