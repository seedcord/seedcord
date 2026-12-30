import { HttpStatus } from '@seedcord/utils/internal/http';
import { RESTJSONErrorCodes } from 'discord-api-types/v10';

import { isForum } from '#src/discord/channelRules';
import { Refusal } from '#src/discord/Refusal';
import { executeWebhook } from '#src/discord/schemas/message';

import { route } from './Route';

import type { ApiRequest } from '#src/discord/ApiRequest';
import type { ChannelState, MessageState, WebhookState } from '#src/discord/state';
import type { World } from '#src/discord/World';
import type { Route } from './Route';
import type { RouteContext } from './RouteContext';

const WEBHOOK = '/webhooks/:webhook/:token';
// ignored because every webhook in the fake can send components
const IGNORED_PARAM = 'with_components';

// Discord serves an interaction's messages under /webhooks because its token works like a webhook's
export function webhookMessageRoutes(context: RouteContext): Route[] {
    const { world, messages, interactions, threads } = context;
    const execute = (request: ApiRequest): object | undefined => {
        const webhook = context.webhook(request);
        const {
            username,
            avatar_url: avatar,
            thread_name: threadName,
            applied_tags: tags,
            ...body
        } = request.parse(executeWebhook);
        const threadId = request.queryParam('thread_id');
        const channel = threadId === null ? world.channel(webhook.channel_id) : threadIn(world, webhook, threadId);
        requireRightTarget(channel, threadName);
        const content = {
            author: {
                id: webhook.id,
                username: username ?? webhook.name ?? '',
                discriminator: '0000',
                global_name: null,
                avatar: avatar ?? null,
                bot: true
            },
            body,
            files: request.files,
            extra: { webhook_id: webhook.id }
        };
        const message =
            threadName === undefined
                ? messages.post({ ...content, channel })
                : threads.startPost({
                      parent: channel,
                      body: { name: threadName, applied_tags: tags },
                      message: content
                  });
        return request.queryParam('wait') === 'true' ? messages.view(message) : undefined;
    };
    const messageOf = (request: ApiRequest): MessageState => {
        const webhook = context.webhook(request);
        const message = world.messages.get(request.param('message'));
        if (message?.data.webhook_id !== webhook.id) throw Refusal.unknown('message');
        const channelId = request.queryParam('thread_id') ?? webhook.channel_id;
        if (message.data.channel_id === channelId) return message;
        throw Refusal.unknown('message', "A webhook's message in a thread needs that thread's id as thread_id.");
    };

    return [
        route('POST', '/interactions/:interaction/:token/callback', (request) => interactions.respond(request)),
        route('POST', WEBHOOK, (request) => {
            request.skipParams(IGNORED_PARAM);
            const interaction = interactions.byWebhook(request);
            // Discord returns an interaction's message with or without this one
            if (interaction) request.skipParams('wait');
            return interaction ? interactions.followUp(interaction, request) : execute(request);
        }),
        route('GET', `${WEBHOOK}/messages/:message`, (request) => {
            const interaction = interactions.byWebhook(request);
            return messages.view(interaction ? interactions.messageOf(interaction, request) : messageOf(request));
        }),
        route('PATCH', `${WEBHOOK}/messages/:message`, (request) => {
            request.skipParams(IGNORED_PARAM);
            const interaction = interactions.byWebhook(request);
            if (interaction) return interactions.editMessage(interaction, request);
            return messages.view(messages.edit(messageOf(request), request.body, request.files));
        }),
        route('DELETE', `${WEBHOOK}/messages/:message`, (request) => {
            const interaction = interactions.byWebhook(request);
            messages.remove(interaction ? interactions.messageOf(interaction, request) : messageOf(request));
        })
    ];
}

function threadIn(world: World, { channel_id: channelId }: WebhookState, threadId: string): ChannelState {
    const thread = world.channel(threadId);
    if (thread.parent_id === channelId) return thread;
    const { code, message } = Refusal.unknown('channel');
    // Discord answers 400 here and 404 for an unknown id
    throw new Refusal(HttpStatus.BadRequest, code, message, { hint: "The thread isn't in the webhook's channel." });
}

function requireRightTarget(channel: ChannelState, threadName: string | undefined): void {
    if (isForum(channel) === (threadName !== undefined)) return;
    const [code, message] = isForum(channel)
        ? [
              RESTJSONErrorCodes.WebhooksPostedToForumChannelsMustHaveAThreadNameOrThreadId,
              'Webhooks posted to forum channels must have a thread_name or thread_id'
          ]
        : [
              RESTJSONErrorCodes.WebhooksCanOnlyCreateThreadsInForumChannels,
              'Webhooks can only create threads in forum channels'
          ];
    throw new Refusal(HttpStatus.BadRequest, code, message);
}
