import { DiscordAPIError } from '@discordjs/rest';
import { readBotToken, takesWebhookEvents } from '@seedcord/core/internal';
import { SeedcordErrorCode } from '@seedcord/errors';
import { SeedcordError } from '@seedcord/errors/internal';
import { KeyedQueue } from '@seedcord/utils/internal';
import { ApplicationWebhookEventStatus, RESTJSONErrorCodes, Routes } from 'discord-api-types/v10';

import { restOf } from '#core/discord/restOf';

import type { REST } from '@discordjs/rest';
import type { DiscordSubscription } from '@seedcord/core/internal';
import type { BotToken } from '@seedcord/errors/internal';
import type { DiscordEndpoints, SeedcordInstance } from '@seedcord/types/internal';
import type { RESTPatchCurrentApplicationJSONBody } from 'discord-api-types/v10';

export interface DevBot {
    readonly instance: SeedcordInstance;
    readonly endpoints: DiscordEndpoints;
}

type Urls = Readonly<Record<'interactions' | 'webhookEvents', string | null>>;

// the bot answers on any path. On an edge bot, cloudflare answers a POST to a page at / with a
// 405 before the bot runs. Plugin routes are unlikely to sit under /__seedcord/
function urlsFor(tunnel: string): Readonly<Record<keyof Urls, string>> {
    const base = tunnel.endsWith('/') ? tunnel : `${tunnel}/`;
    return {
        interactions: new URL('__seedcord/interactions', base).href,
        webhookEvents: new URL('__seedcord/webhook-events', base).href
    };
}

const CLEARED: Urls = { interactions: null, webhookEvents: null };

export type EndpointRest = Pick<REST, 'patch'>;

// discord verifies each url with a signed ping. The ping fails until Discord can resolve the tunnel hostname
function unverifiedUrl(error: unknown, urls: Readonly<Record<keyof Urls, string>>): string | undefined {
    if (!(error instanceof DiscordAPIError) || error.code !== RESTJSONErrorCodes.InvalidFormBodyOrContentType) {
        return undefined;
    }

    const { rawError } = error;
    if (!('errors' in rawError)) return undefined;
    if (refused(rawError.errors, 'interactions_endpoint_url')) return urls.interactions;
    if (refused(rawError.errors, 'event_webhooks_url')) return urls.webhookEvents;
    return undefined;
}

// discord sends a null errors field on some refusals
function refused(errors: unknown, field: string): boolean {
    return typeof errors === 'object' && errors !== null && field in errors;
}

interface WrittenEndpoints {
    readonly applicationId: string;
    readonly url: string;
    readonly subscription: DiscordSubscription;
    // clear() needs this client because readBotToken throws after the edge session that bound .dev.vars stops
    readonly rest: EndpointRest;
}

export class AppEndpoints {
    private written: WrittenEndpoints | undefined;
    private readonly writes = new KeyedQueue();

    // read per request because a restart reloads .env and the bot
    constructor(
        private readonly token: () => BotToken,
        private readonly rest: (instance: SeedcordInstance) => EndpointRest
    ) {}

    public static create(): AppEndpoints {
        // without this the client silently waits out an exhausted bucket and the cli looks frozen
        return new AppEndpoints(readBotToken, (instance) => restOf(instance, { rejectOnRateLimit: ['/applications'] }));
    }

    // keeps a client built from the restarted bot because its token may have been reset. clear() writes with it
    public reuse(url: string, bot: DevBot): boolean {
        const { written } = this;
        if (written?.url !== url || written.applicationId !== this.token().applicationId) return false;
        if (!sameSubscription(written.subscription, bot.endpoints)) return false;

        this.written = { ...written, rest: this.rest(bot.instance) };
        return true;
    }

    public set(url: string, signal: AbortSignal, { instance, endpoints }: DevBot): Promise<void> {
        return this.inOrder(async () => {
            signal.throwIfAborted();
            const { applicationId } = this.token();
            const rest = this.rest(instance);
            const urls = urlsFor(url);
            try {
                await write(rest, bodyFor(urls, endpoints, this.wroteWebhooks));
            } catch (error: unknown) {
                const unverified = unverifiedUrl(error, urls);
                if (unverified === undefined) throw error;
                throw new SeedcordError(SeedcordErrorCode.CliTunnelNotVerified, [unverified]);
            }

            this.written = { applicationId, url, subscription: endpoints, rest };
        });
    }

    public clear(): Promise<void> {
        return this.inOrder(async () => {
            if (!this.written) return;
            const { rest, subscription } = this.written;
            await write(
                rest,
                bodyFor(CLEARED, { interactions: subscription.interactions, webhookTypes: [] }, this.wroteWebhooks)
            );
            this.written = undefined;
        });
    }

    // one write at a time, otherwise discord can get the older of two PATCHes last and keep its body
    private inOrder(task: () => Promise<void>): Promise<void> {
        return this.writes.run('endpoints', task);
    }

    private get wroteWebhooks(): boolean {
        return this.written !== undefined && takesWebhookEvents(this.written.subscription);
    }
}

function sameSubscription(a: DiscordSubscription, b: DiscordSubscription): boolean {
    const sameTypes = new Set(a.webhookTypes).symmetricDifference(new Set(b.webhookTypes)).size === 0;
    return a.interactions === b.interactions && sameTypes;
}

// for a bot without webhook handlers, the body skips the webhook fields unless this session turned them on
function bodyFor(
    urls: Urls,
    subscription: DiscordSubscription,
    wroteWebhooks: boolean
): RESTPatchCurrentApplicationJSONBody {
    const webhooksOn: RESTPatchCurrentApplicationJSONBody = {
        event_webhooks_url: urls.webhookEvents,
        event_webhooks_status: ApplicationWebhookEventStatus.Enabled,
        event_webhooks_types: subscription.webhookTypes
    };
    return {
        ...(subscription.interactions && { interactions_endpoint_url: urls.interactions }),
        ...(takesWebhookEvents(subscription) ? webhooksOn : wroteWebhooks && WEBHOOKS_OFF)
    };
}

const WEBHOOKS_OFF: RESTPatchCurrentApplicationJSONBody = {
    event_webhooks_url: null,
    event_webhooks_status: ApplicationWebhookEventStatus.Disabled,
    event_webhooks_types: []
};

async function write(rest: EndpointRest, body: RESTPatchCurrentApplicationJSONBody): Promise<void> {
    await rest.patch(Routes.currentApplication(), { body });
}
