import { HttpStatus } from '@seedcord/utils/internal/http';
import { ApplicationIntegrationType, ApplicationWebhookEventType, OAuth2Scopes } from 'discord-api-types/v10';
import { describe, expect, it, vi } from 'vite-plus/test';

import { answerDiscordOrPlugins, TUNNEL_CHECK_REQUEST } from '#src/answerDiscordOrPlugins';
import { Kv } from '#src/kv/Kv';
import { MemoryDriver } from '#src/kv/MemoryDriver';
import { WebhookEventSource } from '#src/receiver/WebhookEventSource';
import { WebhookReceiver } from '#src/receiver/WebhookReceiver';
import { createSigner } from '#tests/utils/ed25519';

import type { Signer } from '#tests/utils/ed25519';

const encoder = new TextEncoder();

const USER = { id: '80351110224678912', username: 'nelly', discriminator: '0', global_name: null, avatar: null };

const AUTHORIZED = {
    version: 1,
    application_id: '1',
    type: 1,
    event: {
        type: ApplicationWebhookEventType.ApplicationAuthorized,
        timestamp: '2026-12-04T00:33:15.680116',
        data: {
            integration_type: ApplicationIntegrationType.UserInstall,
            scopes: [OAuth2Scopes.ApplicationsCommands],
            user: USER
        }
    }
};

const nowSeconds = (): string => String(Math.floor(Date.now() / 1000));

async function signed(signer: Signer, payload: unknown, timestamp = nowSeconds()): Promise<Request> {
    const body = encoder.encode(JSON.stringify(payload));
    return new Request('https://bot.example/', {
        method: 'POST',
        headers: { 'x-signature-ed25519': await signer.sign(timestamp, body), 'x-signature-timestamp': timestamp },
        body
    });
}

async function receiver(): Promise<{ signer: Signer; source: WebhookEventSource; receiver: WebhookReceiver }> {
    const signer = await createSigner();
    const source = new WebhookEventSource();
    return { signer, source, receiver: new WebhookReceiver(signer.publicKeyHex, new Kv(new MemoryDriver()), source) };
}

describe('WebhookReceiver', () => {
    it('answers a ping with 204 before any handler is registered', async () => {
        const { signer, receiver: events } = await receiver();

        const response = await events.answer(await signed(signer, { version: 1, application_id: '1', type: 0 }));

        expect(response.status).toBe(HttpStatus.NoContent);
    });

    it('answers 401 to a body signed by another key', async () => {
        const { receiver: events } = await receiver();
        const other = await createSigner();

        const response = await events.answer(await signed(other, AUTHORIZED));

        expect(response.status).toBe(HttpStatus.Unauthorized);
    });

    it('answers 400 to a signed body that is not a webhook event', async () => {
        const { signer, receiver: events } = await receiver();

        const response = await events.answer(await signed(signer, { type: 1 }));

        expect(response.status).toBe(HttpStatus.BadRequest);
    });

    it('passes the data and the time Discord sent it, read as UTC', async () => {
        const { signer, source, receiver: events } = await receiver();
        const listener = vi.fn();
        source.listen('applicationAuthorized', listener);

        const response = await events.answer(await signed(signer, AUTHORIZED));

        expect(response.status).toBe(HttpStatus.NoContent);
        expect(listener).toHaveBeenCalledExactlyOnceWith([AUTHORIZED.event.data, new Date('2026-12-04T00:33:15.680Z')]);
    });

    it('runs an event once when Discord retries it with a new signature', async () => {
        const { signer, source, receiver: events } = await receiver();
        const listener = vi.fn();
        source.listen('applicationAuthorized', listener);

        await events.answer(await signed(signer, AUTHORIZED));
        const retry = await events.answer(await signed(signer, AUTHORIZED, String(Number(nowSeconds()) + 1)));

        expect(retry.status).toBe(HttpStatus.NoContent);
        expect(listener).toHaveBeenCalledOnce();
    });

    it('answers 204 to an event type seedcord does not handle', async () => {
        const { signer, source, receiver: events } = await receiver();
        const listener = vi.fn();
        source.listen('applicationAuthorized', listener);
        const quest = {
            ...AUTHORIZED,
            event: { type: ApplicationWebhookEventType.QuestUserEnrollment, timestamp: '2026-12-04T00:33:15' }
        };

        const response = await events.answer(await signed(signer, quest));

        expect(response.status).toBe(HttpStatus.NoContent);
        expect(listener).not.toHaveBeenCalled();
    });
});

describe("seedcord dev's tunnel probe", () => {
    it('gets a 401 from a gateway bot that only takes webhook events', async () => {
        const { receiver: webhookEvents } = await receiver();
        const plugins = { answer: () => Promise.resolve(undefined) };

        const response = await answerDiscordOrPlugins(
            new Request('https://bot.example/', TUNNEL_CHECK_REQUEST),
            plugins,
            { webhookEvents }
        );

        expect(response.status).toBe(HttpStatus.Unauthorized);
    });
});
