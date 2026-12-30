import { ReactionType } from 'discord-api-types/v10';

import { emojiKey } from '#src/discord/emojis';

import { pageById } from './pageById';
import { route } from './Route';

import type { ApiRequest } from '#src/discord/ApiRequest';
import type { PermissionName } from '#src/discord/permissions';
import type { Route } from './Route';
import type { RouteContext } from './RouteContext';

const REACTIONS = '/channels/:channel/messages/:message/reactions';
const PAGE = { fallback: 25, max: 100 };

export function reactionRoutes(context: RouteContext): Route[] {
    const { world, reactions } = context;
    const emojiIn = (request: ApiRequest): string => emojiKey(request.param('emoji'));
    return [
        route('PUT', `${REACTIONS}/:emoji/@me`, (request) => {
            const emoji = emojiIn(request);
            const message = context.messageTo('react', request);
            // Discord only needs AddReactions for an emoji that isn't on the message yet
            if (!message.reactions.has(emoji)) context.message(request, 'AddReactions');
            reactions.add(message, emoji, world.caller.user.id);
        }),
        route('GET', `${REACTIONS}/:emoji`, (request) => {
            const users = context.message(request).reactions.get(emojiIn(request)) ?? [];
            // the fake doesn't have burst reactions
            const isBurst = request.queryParam('type') === String(ReactionType.Burst);
            const page = pageById(request, { items: isBurst ? [] : users, idOf: (id) => id, size: PAGE });
            return page.map((id) => world.user(id));
        }),
        route('DELETE', `${REACTIONS}/:emoji/:user`, (request) => {
            const { id } = world.user(request.param('user'));
            const permissions: PermissionName[] = id === world.caller.user.id ? [] : ['ManageMessages'];
            const message = context.messageTo('react', request, ...permissions);
            reactions.remove(message, emojiIn(request), id);
        }),
        route('DELETE', REACTIONS, (request) => {
            reactions.removeAll(context.messageTo('react', request, 'ManageMessages'));
        }),
        route('DELETE', `${REACTIONS}/:emoji`, (request) => {
            const message = context.messageTo('react', request, 'ManageMessages');
            reactions.removeEmoji(message, emojiIn(request));
        })
    ];
}
