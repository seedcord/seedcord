import { DiscordAPIError, RateLimitError, REST } from '@discordjs/rest';
import { isSeedcordError, SeedcordErrorCode } from '@seedcord/errors';
import { HttpStatus } from '@seedcord/utils/internal/http';
import {
    ApplicationWebhookEventStatus,
    ApplicationWebhookEventType,
    RESTJSONErrorCodes,
    Routes
} from 'discord-api-types/v10';
import { assert, describe, expect, it, vi } from 'vite-plus/test';

import { AppEndpoints } from '#commands/dev/tunnel/AppEndpoints';
import { bindEnv } from '#tests/bindEnv';
import { FAKE_TOKEN } from '#tests/commands/build/smoke';
import { fakeDiscordApi } from '#tests/fakeDiscordApi';

import type { DevBot, EndpointRest } from '#commands/dev/tunnel/AppEndpoints';
import type { BotToken } from '@seedcord/errors/internal';
import type { SeedcordInstance } from '@seedcord/types/internal';

const TUNNEL = 'https://abc.trycloudflare.com';
const RUNNING = new AbortController().signal;
const TOKEN: BotToken = { value: 'first-token', applicationId: '1' };
const AUTHORIZED = [ApplicationWebhookEventType.ApplicationAuthorized];

// justified: these tests replace the rest factory, the only reader of the instance
const INSTANCE = {} as SeedcordInstance;

function botWith(interactions: boolean, webhookTypes: ApplicationWebhookEventType[] = []): DevBot {
    return { instance: INSTANCE, endpoints: { port: 3000, interactions, webhookTypes } };
}

const HTTP_BOT = botWith(true);

function endpointsFor(client: EndpointRest): AppEndpoints {
    return new AppEndpoints(
        () => TOKEN,
        () => client
    );
}

function rest(): { rest: EndpointRest; patch: ReturnType<typeof vi.fn> } {
    const patch = vi.fn().mockResolvedValue({});
    return { rest: { patch }, patch };
}

function refusalWith(errors: unknown): DiscordAPIError {
    return new DiscordAPIError(
        // justified: the field is typed as an optional object, and a null arrives on the wire
        { code: RESTJSONErrorCodes.InvalidFormBodyOrContentType, message: 'Invalid Form Body', errors } as never,
        RESTJSONErrorCodes.InvalidFormBodyOrContentType,
        HttpStatus.BadRequest,
        'PATCH',
        'https://discord.com/api/v10/applications/@me',
        { body: undefined, files: undefined }
    );
}

// Discord returns this until it can resolve the tunnel hostname
function unverifiable(field: string): DiscordAPIError {
    return refusalWith({ [field]: { _errors: [{ code: 'URL_INVALID', message: 'could not be verified.' }] } });
}

async function rejectionOf(work: Promise<unknown>): Promise<unknown> {
    return work.then(
        () => null,
        (caught: unknown) => caught
    );
}

describe('AppEndpoints', () => {
    it("writes through the bot's own REST options", async () => {
        const discord = await fakeDiscordApi();
        using _env = bindEnv({ DISCORD_BOT_TOKEN: FAKE_TOKEN });
        // justified: create reads only rest off the instance
        const instance = { rest: new REST({ api: discord.api }) } as SeedcordInstance;

        await AppEndpoints.create().set(TUNNEL, RUNNING, { ...HTTP_BOT, instance });

        expect(discord.routes).toEqual([Routes.currentApplication()]);
    });

    it.each([
        [TUNNEL, TUNNEL],
        [`${TUNNEL}/`, TUNNEL],
        ['https://bot.example.com/app', 'https://bot.example.com/app']
    ])('patches only the interactions url of an http app without webhook handlers, from %s', async (tunnel, base) => {
        const { rest: client, patch } = rest();

        await endpointsFor(client).set(tunnel, RUNNING, HTTP_BOT);

        expect(patch).toHaveBeenCalledExactlyOnceWith(Routes.currentApplication(), {
            body: { interactions_endpoint_url: `${base}/__seedcord/interactions` }
        });
    });

    it('turns off only the webhook events it turned on', async () => {
        const { rest: client, patch } = rest();
        const endpoints = endpointsFor(client);
        const webhooksOff = {
            event_webhooks_url: null,
            event_webhooks_status: ApplicationWebhookEventStatus.Disabled,
            event_webhooks_types: []
        };

        await endpoints.set(TUNNEL, RUNNING, botWith(true, AUTHORIZED));
        await endpoints.set(TUNNEL, RUNNING, HTTP_BOT);
        expect(patch).toHaveBeenLastCalledWith(Routes.currentApplication(), {
            body: { interactions_endpoint_url: `${TUNNEL}/__seedcord/interactions`, ...webhooksOff }
        });

        await endpoints.clear();
        expect(patch).toHaveBeenLastCalledWith(Routes.currentApplication(), {
            body: { interactions_endpoint_url: null }
        });
    });

    it("subscribes the app to a gateway bot's webhook event types without writing an interactions url", async () => {
        const { rest: client, patch } = rest();

        await endpointsFor(client).set(TUNNEL, RUNNING, botWith(false, AUTHORIZED));

        expect(patch).toHaveBeenCalledExactlyOnceWith(Routes.currentApplication(), {
            body: {
                event_webhooks_url: `${TUNNEL}/__seedcord/webhook-events`,
                event_webhooks_status: ApplicationWebhookEventStatus.Enabled,
                event_webhooks_types: AUTHORIZED
            }
        });
    });

    it('rethrows any other rejection without retrying', async () => {
        const { rest: client, patch } = rest();
        patch.mockRejectedValue(new Error('401 Unauthorized'));

        await expect(endpointsFor(client).set(TUNNEL, RUNNING, HTTP_BOT)).rejects.toThrow('401');
        expect(patch).toHaveBeenCalledOnce();
    });

    it.each([
        ['interactions_endpoint_url', `${TUNNEL}/__seedcord/interactions`],
        ['event_webhooks_url', `${TUNNEL}/__seedcord/webhook-events`]
    ])('translates a verification refusal of %s into a seedcord error for %s', async (field, refusedUrl) => {
        const { rest: client, patch } = rest();
        patch.mockRejectedValue(unverifiable(field));

        const error = await rejectionOf(endpointsFor(client).set(TUNNEL, RUNNING, botWith(true, AUTHORIZED)));

        assert(isSeedcordError(error, undefined, SeedcordErrorCode.CliTunnelNotVerified));
        expect(error.message).toContain(refusedUrl);
        expect(patch).toHaveBeenCalledOnce();
    });

    it('rethrows a refusal whose errors field is null', async () => {
        const { rest: client, patch } = rest();
        const refusal = refusalWith(null);
        patch.mockRejectedValue(refusal);

        await expect(endpointsFor(client).set(TUNNEL, RUNNING, HTTP_BOT)).rejects.toBe(refusal);
    });

    it('rejects with the rate limit error itself', async () => {
        const { rest: client } = rest();
        const limited = new RateLimitError({
            timeToReset: 60_000,
            limit: 10,
            method: 'PATCH',
            hash: 'x',
            url: 'https://discord.com/api/v10/applications/@me',
            route: '/applications/@me',
            majorParameter: '',
            global: false,
            retryAfter: 60_000,
            sublimitTimeout: 0,
            scope: 'user'
        });
        client.patch = vi.fn().mockRejectedValue(limited);

        await expect(endpointsFor(client).set(TUNNEL, RUNNING, HTTP_BOT)).rejects.toBe(limited);
    });

    it('sends a second write only after the first one finishes', async () => {
        const first = Promise.withResolvers<unknown>();
        const patch = vi.fn().mockReturnValueOnce(first.promise).mockResolvedValue({});
        const endpoints = endpointsFor({ patch });

        const older = endpoints.set(TUNNEL, RUNNING, botWith(false));
        const newer = endpoints.set(TUNNEL, RUNNING, botWith(false, AUTHORIZED));
        await Promise.resolve();
        const sentBeforeFirstFinished = patch.mock.calls.length;
        first.resolve({});
        await Promise.all([older, newer]);

        expect(sentBeforeFirstFinished).toBe(1);
        expect(patch).toHaveBeenLastCalledWith(Routes.currentApplication(), {
            body: {
                event_webhooks_url: `${TUNNEL}/__seedcord/webhook-events`,
                event_webhooks_status: ApplicationWebhookEventStatus.Enabled,
                event_webhooks_types: AUTHORIZED
            }
        });
    });

    it('skips the write once the attempt is aborted', async () => {
        const { rest: client, patch } = rest();
        const attempt = new AbortController();
        attempt.abort();

        await expect(endpointsFor(client).set(TUNNEL, attempt.signal, HTTP_BOT)).rejects.toThrow();
        expect(patch).not.toHaveBeenCalled();
    });

    it('clears the urls it set and turns webhook events off, and skips the write before any set', async () => {
        const { rest: client, patch } = rest();
        const endpoints = endpointsFor(client);

        await endpoints.clear();
        expect(patch).not.toHaveBeenCalled();

        await endpoints.set(TUNNEL, RUNNING, botWith(true, AUTHORIZED));
        await endpoints.clear();
        expect(patch).toHaveBeenLastCalledWith(Routes.currentApplication(), {
            body: {
                interactions_endpoint_url: null,
                event_webhooks_url: null,
                event_webhooks_status: ApplicationWebhookEventStatus.Disabled,
                event_webhooks_types: []
            }
        });
    });

    it('clears with its first token once the session that loaded it has stopped', async () => {
        const { endpoints, writtenWith, readToken } = recordingEndpoints();

        await endpoints.set(TUNNEL, RUNNING, HTTP_BOT);
        readToken(unset);
        await endpoints.clear();

        expect(writtenWith).toEqual(['first-token', 'first-token']);
    });

    it('reuses the urls only for a restarted bot of the same application with the same types', async () => {
        const { endpoints, writtenWith, readToken } = recordingEndpoints();
        await endpoints.set(TUNNEL, RUNNING, HTTP_BOT);

        readToken(() => ({ value: 'reset-token', applicationId: TOKEN.applicationId }));
        expect(endpoints.reuse(TUNNEL, HTTP_BOT)).toBe(true);
        expect(endpoints.reuse(TUNNEL, botWith(true, AUTHORIZED))).toBe(false);
        readToken(() => ({ value: 'other-app-token', applicationId: '2' }));
        expect(endpoints.reuse(TUNNEL, HTTP_BOT)).toBe(false);

        readToken(unset);
        await endpoints.clear();
        expect(writtenWith).toEqual(['first-token', 'reset-token']);
    });
});

// readBotToken throws this after the session that bound .dev.vars stops
function unset(): BotToken {
    throw new Error('DISCORD_BOT_TOKEN is unset');
}

function recordingEndpoints(): {
    endpoints: AppEndpoints;
    writtenWith: string[];
    readToken: (next: () => BotToken) => void;
} {
    const writtenWith: string[] = [];
    let token = (): BotToken => TOKEN;
    const endpoints = new AppEndpoints(
        () => token(),
        () => {
            const { value } = token();
            return { patch: () => Promise.resolve(writtenWith.push(value)) };
        }
    );
    return { endpoints, writtenWith, readToken: (next) => (token = next) };
}
