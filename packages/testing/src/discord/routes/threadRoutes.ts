import { ChannelType } from 'discord-api-types/v10';

import { isForum } from '#src/discord/channelRules';
import { contentPermissions } from '#src/discord/contentRules';
import { messageBodies } from '#src/discord/schemas/message';
import { requestBody } from '#src/discord/spec/requestBody';
import { trimmedName } from '#src/discord/spec/trimmed';

import { Created, route } from './Route';

import type { Route } from './Route';
import type { RouteContext } from './RouteContext';
import type {
    RESTPostAPIChannelMessagesThreadsJSONBody,
    RESTPostAPIChannelThreadsJSONBody
} from 'discord-api-types/v10';

const messageThread = trimmedName(
    requestBody<RESTPostAPIChannelMessagesThreadsJSONBody>('CreateTextThreadWithMessageRequest')
);
const threadBody = trimmedName(requestBody<RESTPostAPIChannelThreadsJSONBody>('CreateTextThreadWithoutMessageRequest'));

export function threadRoutes(context: RouteContext): Route[] {
    const { world, messages, threads } = context;
    return [
        route('POST', '/channels/:channel/messages/:message/threads', (request) => {
            const message = context.message(request, 'CreatePublicThreads');
            return new Created(world.show(threads.startFrom(message, request.parse(messageThread))));
        }),
        route('POST', '/channels/:channel/threads', (request) => {
            const parent = world.channel(request.param('channel'));
            if (isForum(parent)) {
                const { message: body, ...fields } = request.parse(messageBodies(world.caller.user).forumPost);
                const { files } = request;
                context.channel(request, 'SendMessages', ...contentPermissions(body, files));
                const first = threads.startPost({
                    parent,
                    body: fields,
                    message: { author: world.caller.user, body, files }
                });
                const thread = world.channel(first.data.channel_id);
                return new Created({ ...world.show(thread), message: messages.view(first) });
            }
            const body = request.parse(threadBody);
            const type = body.type ?? ChannelType.PrivateThread;
            context.channel(
                request,
                type === ChannelType.PrivateThread ? 'CreatePrivateThreads' : 'CreatePublicThreads'
            );
            return new Created(world.show(threads.start({ parent, body, type })));
        })
    ];
}
