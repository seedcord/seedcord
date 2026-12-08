import { ApplicationWebhookEventType } from 'discord-api-types/v10';
import { describe, expect, it, onTestFinished } from 'vite-plus/test';

import { setDevChannel } from '#hmr/devChannel';
import { reportDiscordEndpoints } from '#hmr/reportDiscordEndpoints';
import { WebhookEvents } from '#src/receiver/WebhookEvents';
import { WebhookEventSource } from '#src/receiver/WebhookEventSource';

function recordingCli(): [event: string, data: unknown][] {
    const sent: [string, unknown][] = [];
    setDevChannel({ send: (event, data) => void sent.push([event, data]), on: () => undefined, off: () => undefined });
    onTestFinished(() => setDevChannel(undefined));
    return sent;
}

const answer = (): Promise<Response> => Promise.resolve(new Response());

describe('reportDiscordEndpoints', () => {
    it('reports the endpoints again each time a webhook event type gets its first listener', () => {
        const sent = recordingCli();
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
