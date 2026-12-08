import { WebhookEvents } from '@seedcord/core';
import { HttpStatus } from '@seedcord/utils/internal/http';
import {
    ApplicationIntegrationType,
    ApplicationWebhookEventType,
    ApplicationWebhookType,
    OAuth2Scopes
} from 'discord.js';
import { Envapter, PortableSource } from 'envapt';
import { describe, expect, it } from 'vite-plus/test';

import { RegisterEvent } from '#bDecorators/Events';
import { EventHandler } from '#handlers/event';
import { Plugin } from '#src/Plugin';
import { Seedcord } from '#src/Seedcord';
import { createSigner } from '#tests/utils/ed25519';
import { readyOnLogin } from '#tests/utils/readyOnLogin';
import { testConfig } from '#tests/utils/test-config';

import type { WebhookEventPayloads } from '@seedcord/core';

const INSTALL = {
    integration_type: ApplicationIntegrationType.UserInstall,
    scopes: [OAuth2Scopes.ApplicationsCommands],
    user: { id: '80351110224678912', username: 'nelly', discriminator: '0', global_name: null, avatar: null }
};

const AUTHORIZED = JSON.stringify({
    version: 1,
    application_id: '1',
    type: ApplicationWebhookType.Event,
    event: {
        type: ApplicationWebhookEventType.ApplicationAuthorized,
        timestamp: '2026-12-04T00:33:15.680116',
        data: INSTALL
    }
});

describe('webhook events on a gateway bot', () => {
    it("calls the applicationAuthorized handler with the event's data and sentAt date", async () => {
        const seen = Promise.withResolvers<WebhookEventPayloads['applicationAuthorized']>();
        @RegisterEvent([WebhookEvents.ApplicationAuthorized])
        class Installs extends EventHandler<typeof WebhookEvents.ApplicationAuthorized> {
            public execute(): void {
                seen.resolve(this.event);
            }
        }
        class Listens extends Plugin {
            public override readonly contributes = [Installs];
        }
        const signer = await createSigner();
        Envapter.useSource(new PortableSource({ DISCORD_PUBLIC_KEY: signer.publicKeyHex }));
        await using seedcord = new Seedcord(testConfig()).attach('listens', Listens);
        readyOnLogin(seedcord);
        await seedcord.start();

        const response = await seedcord.fetch(await signer.signedRequest(AUTHORIZED));

        expect(response.status).toBe(HttpStatus.NoContent);
        expect(await seen.promise).toEqual([INSTALL, new Date('2026-12-04T00:33:15.680Z')]);
    });

    it("passes a webhook event to the plugins when the bot doesn't have a webhook handler", async () => {
        class OwnWebhooks extends Plugin {
            public override fetch(): Response {
                return new Response('plugin');
            }
        }
        const signer = await createSigner();
        await using seedcord = new Seedcord(testConfig()).attach('webhooks', OwnWebhooks);
        readyOnLogin(seedcord);
        await seedcord.start();

        const response = await seedcord.fetch(await signer.signedRequest(AUTHORIZED));

        expect(await response.text()).toBe('plugin');
    });
});
