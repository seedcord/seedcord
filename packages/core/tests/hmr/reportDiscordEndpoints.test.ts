import { ApplicationWebhookEventType } from 'discord-api-types/v10';
import { describe, expect, it } from 'vite-plus/test';

import { setDevChannel } from '#hmr/devChannel';
import { reportDiscordEndpoints } from '#hmr/reportDiscordEndpoints';
import { WebhookEvents } from '#src/receiver/WebhookEvents';
import { WebhookEventSource } from '#src/receiver/WebhookEventSource';
import { fakeCliChannel } from '#tests/utils/fakeCliChannel';

const answer = (): Promise<Response> => Promise.resolve(new Response());

describe('reportDiscordEndpoints', () => {
    it('reports the endpoints again each time a webhook event type gets its first listener', () => {
        const { channel, sent } = fakeCliChannel();
        setDevChannel(channel);
        using _open = { [Symbol.dispose]: () => setDevChannel(undefined) };
        const source = new WebhookEventSource();
        source.listen(WebhookEvents.ApplicationAuthorized, () => undefined);

        reportDiscordEndpoints({ interactions: answer, webhookEvents: { answer, source } }, 3000);
        source.listen(WebhookEvents.ApplicationAuthorized, () => undefined);
        source.listen(WebhookEvents.EntitlementCreate, () => undefined);

        const authorized = ApplicationWebhookEventType.ApplicationAuthorized;
        expect(sent).toEqual([
            ['seedcord:discord-endpoints', { port: 3000, interactions: true, webhookTypes: [authorized] }],
            [
                'seedcord:discord-endpoints',
                {
                    port: 3000,
                    interactions: true,
                    webhookTypes: [authorized, ApplicationWebhookEventType.EntitlementCreate]
                }
            ]
        ]);
    });
});
