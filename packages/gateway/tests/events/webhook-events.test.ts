import { WebhookEvents } from '@seedcord/core';
import { setDevChannel } from '@seedcord/core/internal';
import { HttpStatus } from '@seedcord/utils/internal/http';
import {
    ApplicationIntegrationType,
    ApplicationWebhookEventType,
    ApplicationWebhookType,
    OAuth2Scopes
} from 'discord.js';
import { Envapter, PortableSource } from 'envapt';
import { describe, expect } from 'vite-plus/test';

import { RegisterEvent } from '#bDecorators/Events';
import { EventHandler } from '#handlers/event';
import { Plugin } from '#src/Plugin';
import { Seedcord } from '#src/Seedcord';
import { createSigner } from '#tests/utils/ed25519';
import { readyOnLogin } from '#tests/utils/readyOnLogin';
import { seedcordPath } from '#tests/utils/source-path';
import { testConfig } from '#tests/utils/test-config';
import { it } from '#tests/utils/test-env';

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
    it("calls the applicationAuthorized handler with the event's data", async () => {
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
        const [data] = await seen.promise;
        expect(data).toEqual(INSTALL);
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

function recordingCli(): Disposable & { readonly sent: [event: string, data: unknown][] } {
    const sent: [string, unknown][] = [];
    setDevChannel({ send: (event, data) => void sent.push([event, data]), on: () => undefined, off: () => undefined });
    return { sent, [Symbol.dispose]: () => setDevChannel(undefined) };
}

function handlerFor(event: string): string {
    return `
        import { EventHandler, RegisterEvent } from '${seedcordPath}';

        @RegisterEvent(['${event}'])
        export class Handler extends EventHandler<'${event}'> {
            public execute(): void {}
        }
    `;
}

describe('webhook events on a gateway bot under seedcord dev', () => {
    it('reports its webhook event types and its port for the tunnel', async ({ testEnv }) => {
        await testEnv.createFile('events/Installs.ts', handlerFor(WebhookEvents.ApplicationAuthorized));
        const { publicKeyHex } = await createSigner();
        Envapter.useSource(new PortableSource({ DISCORD_PUBLIC_KEY: publicKeyHex }));
        using cli = recordingCli();
        await using seedcord = new Seedcord(testConfig({ events: testEnv.resolvePath('events') }));
        readyOnLogin(seedcord);
        await seedcord.start();

        expect(cli.sent).toContainEqual([
            'seedcord:discord-endpoints',
            { port: false, interactions: false, webhookTypes: [ApplicationWebhookEventType.ApplicationAuthorized] }
        ]);
    });

    it('asks for a restart when you save its first webhook event handler', async ({ testEnv }) => {
        await testEnv.createFile('events/Messages.ts', handlerFor('messageCreate'));
        using cli = recordingCli();
        await using seedcord = new Seedcord(testConfig({ events: testEnv.resolvePath('events') }));
        readyOnLogin(seedcord);
        await seedcord.start();
        expect(cli.sent).toContainEqual([
            'seedcord:discord-endpoints',
            { port: false, interactions: false, webhookTypes: [] }
        ]);

        const file = await testEnv.createFile('events/Installs.ts', handlerFor(WebhookEvents.ApplicationAuthorized));
        await seedcord.bot.onHmr({ file, type: 'create' });
        const other = await testEnv.createFile('events/Removals.ts', handlerFor(WebhookEvents.ApplicationDeauthorized));
        await seedcord.bot.onHmr({ file: other, type: 'create' });

        const restarts = cli.sent.filter(([event]) => event === 'seedcord:restart-required');
        expect(restarts).toEqual([['seedcord:restart-required', { file }]]);
    });
});
