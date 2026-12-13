import 'reflect-metadata';

import { CustomId } from '@seedcord/core';
import { emptyRouteMaps, interactionMiddleware, MiddlewareRegistry } from '@seedcord/core/internal';
import { Envapter, PortableSource } from 'envapt';
import { afterEach, describe, expect, it } from 'vite-plus/test';

import { routesOf } from '#src/dispatch/resolve';
import { InteractionEngine } from '#src/InteractionEngine';
import { testCore } from '#tests/helpers/core';
import { createSigner } from '#tests/helpers/ed25519';
import { folderlessConfig, VALID_TOKEN } from '#tests/helpers/fixtures';

import { signedRequest, slashPayload } from './harness';

import type { InteractionMiddlewareConstructor } from '#handlers/constructors';
import type { SubscriptionData } from '@seedcord/core';
import type { CustomIdMatcher } from '@seedcord/types';

async function published(
    payload: object,
    ignoreCustomIds: CustomIdMatcher[] = []
): Promise<SubscriptionData<'anyInteraction'>[]> {
    const signer = await createSigner();
    Envapter.useSource(new PortableSource({ DISCORD_BOT_TOKEN: VALID_TOKEN }));

    const core = testCore(folderlessConfig, VALID_TOKEN);
    const seen: SubscriptionData<'anyInteraction'>[] = [];
    core.bus.on('anyInteraction', (data) => seen.push(data));

    const engine = new InteractionEngine(
        core,
        routesOf(emptyRouteMaps(), { ignoreCustomIds }),
        new MiddlewareRegistry<InteractionMiddlewareConstructor>(interactionMiddleware),
        signer.publicKeyHex
    );
    await engine.handle(await signedRequest(signer, payload));
    return seen;
}

afterEach(() => {
    Envapter.useSource(new PortableSource({}));
});

describe('anyInteraction from the http engine', () => {
    it('publishes every verified interaction with its raw payload', async () => {
        const seen = await published(slashPayload('anything'));

        expect(seen).toHaveLength(1);
        expect(seen[0]?.interaction).toMatchObject({ id: 'int-1', type: 2 });
    });

    it('publishes a click that ignoreCustomIds lists, so other code can answer it', async () => {
        const poll = new CustomId('poll').str('pollId');
        const click = {
            ...slashPayload('anything'),
            type: 3,
            data: { component_type: 2, custom_id: poll.encode({ pollId: 'p1' }) }
        };

        expect(await published(click, [poll])).toHaveLength(1);
    });

    it('skips the publish for a ping', async () => {
        expect(await published({ type: 1, id: 'ping-1', application_id: 'app-1', token: 'tok' })).toHaveLength(0);
    });
});
