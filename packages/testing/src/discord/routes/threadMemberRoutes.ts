import { ChannelType, MessageType } from 'discord-api-types/v10';

import { memberPayload, threadMemberPayload } from '#src/discord/payloads';
import { Refusal } from '#src/discord/Refusal';

import { pageById } from './pageById';
import { route } from './Route';

import type { ApiRequest } from '#src/discord/ApiRequest';
import type { ThreadState } from '#src/discord/state';
import type { Route } from './Route';
import type { RouteContext } from './RouteContext';

const MEMBERS = '/channels/:channel/thread-members';
const PAGE = { fallback: 100, max: 100 };

export function threadMemberRoutes(context: RouteContext): Route[] {
    const { world, messages, threadMembers } = context;
    const threadOf = (request: ApiRequest): ThreadState => {
        const { thread } = context.channel(request);
        if (!thread) throw Refusal.unknown('channel');
        return thread;
    };

    return [
        route('GET', MEMBERS, (request) => {
            world.caller.requireMembersIntent();
            const { members } = threadOf(request);
            const show = ([id, joinedAt]: readonly [string, string]): object =>
                threadMemberPayload(request.param('channel'), id, joinedAt);
            // Discord only splits the list into pages with this on
            if (request.queryParam('with_member') !== 'true') {
                request.skipParams('limit', 'after');
                return Array.from(members, show);
            }
            const guild = world.guildOf(context.channel(request));
            return pageById(request, { items: members, idOf: ([id]) => id, size: PAGE }).flatMap((entry) => {
                const member = guild?.members.get(entry[0]);
                return member ? [{ ...show(entry), member: memberPayload(member) }] : [];
            });
        }),
        route('PUT', `${MEMBERS}/:user`, (request) => {
            const { members, metadata } = threadOf(request);
            const channel = context.channel(request);
            const user = world.user(request.param('user'));
            const isSelf = user.id === world.caller.user.id;
            if (!isSelf) world.caller.requireInChannel(channel, 'SendMessagesInThreads');
            if (metadata.archived) throw Refusal.threadArchived();
            if (members.has(user.id)) return;
            if (!threadMembers.canJoin(channel, user.id)) throw Refusal.missingAccess();
            threadMembers.add(channel, [user.id]);
            if (isSelf) return;
            messages.postSystem({
                channel,
                author: world.caller.user,
                type: MessageType.RecipientAdd,
                mentions: [user]
            });
        }),
        route('DELETE', `${MEMBERS}/:user`, (request) => {
            const channel = context.channel(request);
            const { owner_id: ownerId, metadata, members } = threadOf(request);
            const user = world.user(request.param('user'));
            const isSelf = user.id === world.caller.user.id;
            if (!isSelf) {
                const isCreator = channel.type === ChannelType.PrivateThread && ownerId === world.caller.user.id;
                if (!isCreator) world.caller.requireInChannel(channel, 'ManageThreads');
                if (metadata.archived) throw Refusal.threadArchived();
            }
            if (!members.has(user.id)) return;
            threadMembers.remove(channel, user.id);
            if (isSelf) return;
            messages.postSystem({
                channel,
                author: world.caller.user,
                type: MessageType.RecipientRemove,
                mentions: [user]
            });
        })
    ];
}
