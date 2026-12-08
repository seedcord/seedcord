import { WebhookEvents } from '@seedcord/core';
import { HttpStatus } from '@seedcord/utils/internal/http';
import { ApplicationIntegrationType, ApplicationWebhookEventType, OAuth2Scopes } from 'discord-api-types/v10';
import { describe, expect, it } from 'vite-plus/test';

import { RegisterEvent } from '#src/decorators/RegisterEvent';
import { EventHandler } from '#src/handlers/event/EventHandler';
import { Seedcord } from '#src/node/Seedcord';
import { Plugin } from '#src/Plugin';
import { bindSignedEnv, postSigned, serverConfig } from '#tests/helpers/nodeHost';
import { WEBHOOK_PING, WEBHOOK_USER, webhookEvent } from '#tests/helpers/webhookEvents';

import type { WebhookEventPayloads } from '@seedcord/core';

const INSTALL = {
    integration_type: ApplicationIntegrationType.UserInstall,
    scopes: [OAuth2Scopes.ApplicationsCommands],
    user: WEBHOOK_USER
};

describe('webhook events on an http server bot', () => {
    it('runs an applicationAuthorized handler with the data and the time Discord sent it', async () => {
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
        const signer = await bindSignedEnv();
        await using host = new Seedcord(serverConfig()).attach('listens', Listens);
        await host.start();
        const authorized = webhookEvent(
            ApplicationWebhookEventType.ApplicationAuthorized,
            INSTALL,
            '2026-12-04T00:33:15.680116'
        );

        const response = await postSigned(host, signer, authorized);

        expect(response.status).toBe(HttpStatus.NoContent);
        expect(await seen.promise).toEqual([INSTALL, new Date('2026-12-04T00:33:15.680Z')]);
    });

    it('answers a ping with 204 on a bot without event handlers', async () => {
        const signer = await bindSignedEnv();
        await using host = new Seedcord(serverConfig());
        await host.start();

        const response = await postSigned(host, signer, WEBHOOK_PING);

        expect(response.status).toBe(HttpStatus.NoContent);
    });
});
