import { createHash, randomBytes } from 'node:crypto';

import { ChannelType, GatewayDispatchEvents, RESTJSONErrorCodes, WebhookType } from 'discord-api-types/v10';
import { omit } from 'es-toolkit/object/omit';

import { bytesIn, isAccepted } from '#src/discord/images';
import { isThread } from '#src/discord/permissions';
import { Refusal } from '#src/discord/Refusal';
import { reports } from '#src/discord/schemas/problems';
import { webhookNameProblems } from '#src/discord/schemas/webhookNameProblems';
import { requestBody } from '#src/discord/spec/requestBody';
import { trimmedName } from '#src/discord/spec/trimmed';

import { route } from './Route';

import type { ApiRequest } from '#src/discord/ApiRequest';
import type { ChannelState, WebhookState } from '#src/discord/state';
import type { World } from '#src/discord/World';
import type { Route } from './Route';
import type { RouteContext } from './RouteContext';
import type {
    RESTPatchAPIWebhookJSONBody,
    RESTPatchAPIWebhookWithTokenJSONBody,
    RESTPostAPIChannelWebhookJSONBody
} from 'discord-api-types/v10';
import type { z } from 'zod';

const WITH_TOKEN = '/webhooks/:webhook/:token';
const MAX_IN_CHANNEL = 15;
const TOKEN_BYTES = 51; // 68 characters in base64

const nameAllowed = reports(({ name }: { readonly name?: string | undefined }) => webhookNameProblems('name', name));
const withWebhookName = <Body extends { name?: string | undefined }>(body: z.ZodType<Body>): z.ZodType<Body> =>
    trimmedName(body.check(nameAllowed), 'USERNAME_INVALID');
const newWebhook = withWebhookName(
    requestBody<RESTPostAPIChannelWebhookJSONBody>('POST /channels/{channel_id}/webhooks')
);
const changedWebhook = withWebhookName(requestBody<RESTPatchAPIWebhookJSONBody>('PATCH /webhooks/{webhook_id}'));
const changedWithToken = withWebhookName(
    requestBody<RESTPatchAPIWebhookWithTokenJSONBody>('PATCH /webhooks/{webhook_id}/{webhook_token}')
);

export function webhookRoutes(context: RouteContext): Route[] {
    const { world } = context;
    const emitUpdate = ({ channel_id: channelId, guild_id: guildId }: WebhookState): void => {
        world.emit(GatewayDispatchEvents.WebhooksUpdate, { channel_id: channelId, guild_id: guildId });
    };
    const webhooksWhere = (isListed: (webhook: WebhookState) => boolean): WebhookState[] =>
        world.webhooks.values().filter(isListed).toArray();
    const webhooksIn = (channel: ChannelState): WebhookState[] =>
        webhooksWhere(({ channel_id: id }) => id === channel.id);
    const channelFor = (request: ApiRequest): ChannelState =>
        withWebhooksAllowed(context.channel(request, 'ManageWebhooks'));
    const managed = (webhook: WebhookState): WebhookState => {
        world.caller.requireInChannel(world.channel(webhook.channel_id), 'ManageWebhooks');
        return webhook;
    };

    const change = (webhook: WebhookState, body: RESTPatchAPIWebhookWithTokenJSONBody): WebhookState => {
        Object.assign(webhook, changesIn(body));
        emitUpdate(webhook);
        return webhook;
    };
    const remove = (webhook: WebhookState): void => {
        world.webhooks.delete(webhook.id);
        emitUpdate(webhook);
    };

    return [
        // Discord doesn't check permissions on a route with the token
        route('GET', WITH_TOKEN, (request) => omit(context.webhook(request), ['user'])),
        route('PATCH', WITH_TOKEN, (request) =>
            omit(change(context.webhook(request), request.parse(changedWithToken)), ['user'])
        ),
        route('DELETE', WITH_TOKEN, (request) => remove(context.webhook(request))),
        route('GET', '/webhooks/:webhook', (request) => {
            const webhook = context.webhook(request);
            return isOwn(world, webhook) ? webhook : managed(webhook);
        }),
        route('PATCH', '/webhooks/:webhook', (request) => {
            const webhook = managed(context.webhook(request));
            const body = request.parse(changedWebhook);
            const { channel_id: channelId } = body;
            if (channelId) {
                const channel = withWebhooksAllowed(world.channel(channelId));
                if (channel.guild_id !== webhook.guild_id) throw Refusal.unknown('channel');
                world.caller.requireInChannel(channel, 'ManageWebhooks');
                webhook.channel_id = channelId;
            }
            return change(webhook, body);
        }),
        route('DELETE', '/webhooks/:webhook', (request) => remove(managed(context.webhook(request)))),
        route('GET', '/guilds/:guild/webhooks', (request) => {
            const guild = context.guild(request, 'ManageWebhooks');
            return webhooksWhere(({ guild_id: id }) => id === guild.id);
        }),
        route('GET', '/channels/:channel/webhooks', (request) => webhooksIn(channelFor(request))),
        route('POST', '/channels/:channel/webhooks', (request) => {
            const channel = channelFor(request);
            const { name, avatar } = request.parse(newWebhook);
            if (webhooksIn(channel).length >= MAX_IN_CHANNEL) {
                const code = RESTJSONErrorCodes.MaximumNumberOfWebhooksReached;
                throw Refusal.tooMany(code, 'webhooks', MAX_IN_CHANNEL);
            }
            const id = world.newId();
            const token = newToken();
            const webhook: WebhookState = {
                id,
                type: WebhookType.Incoming,
                token,
                url: `https://discord.com/api/webhooks/${id}/${token}`,
                name,
                avatar: newAvatar(avatar) ?? null,
                channel_id: channel.id,
                application_id: world.caller.isBot ? world.applicationId : null,
                user: world.caller.user,
                ...(channel.guild_id !== undefined && { guild_id: channel.guild_id })
            };
            world.webhooks.set(id, webhook);
            emitUpdate(webhook);
            return webhook;
        })
    ];
}

function changesIn({ name, avatar }: RESTPatchAPIWebhookWithTokenJSONBody): Partial<WebhookState> {
    const changed = newAvatar(avatar);
    return { ...(name !== undefined && { name }), ...(changed !== undefined && { avatar: changed }) };
}

// undefined keeps the old avatar, like Discord does for text that isn't a data URI. any other bad file clears it
function newAvatar(image: string | null | undefined): string | null | undefined {
    if (!image) return image === undefined ? undefined : null;
    const file = bytesIn(image);
    if (!file) return undefined;
    // Discord returns the same hash for the same image
    return isAccepted(file) ? createHash('md5').update(file).digest('hex') : null;
}

function isOwn({ caller, applicationId }: World, webhook: WebhookState): boolean {
    return caller.isBot && webhook.application_id === applicationId;
}

function withWebhooksAllowed(channel: ChannelState): ChannelState {
    if (channel.type === ChannelType.GuildCategory || isThread(channel)) throw Refusal.unknown('channel');
    return channel;
}

// discord.js only accepts a webhook url with a token of 68 characters
function newToken(): string {
    return randomBytes(TOKEN_BYTES).toString('base64url');
}
