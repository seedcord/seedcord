import { WebhookEvents } from '@seedcord/core';
import { Plugin } from '@seedcord/core/plugin';
import { HttpStatus } from '@seedcord/utils/internal/http';
import { ApplicationWebhookEventType } from 'discord-api-types/v10';
import { describe, expect, it } from 'vite-plus/test';

import { RegisterEvent } from '#src/decorators/RegisterEvent';
import { EventHandler } from '#src/handlers/event/EventHandler';
import { nowSeconds, signedRequest } from '#tests/helpers/ed25519';
import { EdgeBot, edgeConfig, signedEnv } from '#tests/helpers/edgeBot';
import { capturingCtx } from '#tests/helpers/interactions';
import { WEBHOOK_USER, webhookEvent } from '#tests/helpers/webhookEvents';

const DEAUTHORIZED = webhookEvent(
    ApplicationWebhookEventType.ApplicationDeauthorized,
    { user: WEBHOOK_USER },
    '2026-12-04T00:40:02.112233'
);

describe('webhook events on an edge bot', () => {
    it('runs a handler under waitUntil and skips the retry of the same body', async () => {
        const seen: string[] = [];
        @RegisterEvent([WebhookEvents.ApplicationDeauthorized])
        class Uninstalls extends EventHandler<typeof WebhookEvents.ApplicationDeauthorized> {
            public execute(): void {
                seen.push(this.event[0].user.id);
            }
        }
        class Listens extends Plugin {
            public override readonly contributes = [Uninstalls];
        }
        using env = await signedEnv();
        using seedcord = new EdgeBot(edgeConfig()).attach('listens', Listens);
        const first = capturingCtx();
        const retry = capturingCtx();

        const delivered = await seedcord.fetch(await signedRequest(env, DEAUTHORIZED), undefined, first);
        await first.settled();
        const retried = await seedcord.fetch(
            await signedRequest(env, DEAUTHORIZED, { timestamp: String(nowSeconds() + 1) }),
            undefined,
            retry
        );
        await retry.settled();

        expect([delivered.status, retried.status]).toEqual([HttpStatus.NoContent, HttpStatus.NoContent]);
        expect(seen).toEqual([WEBHOOK_USER.id]);
    });
});
