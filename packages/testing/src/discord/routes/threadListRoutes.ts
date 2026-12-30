import { Snowflake } from '@sapphire/snowflake';
import { ChannelType } from 'discord-api-types/v10';

import { channelPayload, threadMemberPayload } from '#src/discord/payloads';

import { route } from './Route';

import type { ApiRequest } from '#src/discord/ApiRequest';
import type { PermissionName } from '#src/discord/permissions';
import type { ChannelState, ThreadState } from '#src/discord/state';
import type { Route } from './Route';
import type { RouteContext } from './RouteContext';

const PAGE = { fallback: 50, max: 100 };
const ARCHIVED = '/channels/:channel/threads/archived';

type Thread = ChannelState & { readonly thread: ThreadState };

export function threadListRoutes(context: RouteContext): Route[] {
    const { world } = context;
    const newestFirst = (guildId: string | undefined): Thread[] =>
        world.channels
            .values()
            .filter((channel): channel is Thread => channel.thread !== undefined && channel.guild_id === guildId)
            .toArray()
            .toSorted((left, right) => Snowflake.compare(right.id, left.id));
    const list = (threads: readonly Thread[], hasMore: boolean): object => ({
        threads: threads.map(channelPayload),
        members: threads.flatMap(({ id, thread }) => {
            const joinedAt = thread.members.get(world.caller.user.id);
            return joinedAt === undefined ? [] : [threadMemberPayload(id, world.caller.user.id, joinedAt)];
        }),
        has_more: hasMore
    });
    const archivedIn = (request: ApiRequest, ...permissions: PermissionName[]): Thread[] => {
        const channel = context.channel(request, 'ReadMessageHistory', ...permissions);
        return newestFirst(channel.guild_id).filter(
            ({ parent_id: parent, thread }) => parent === channel.id && thread.metadata.archived
        );
    };
    const page = (request: ApiRequest, threads: readonly Thread[]): object => {
        const limit = request.limit(PAGE);
        // Discord sets has_more to true on every full page, even the last one
        return list(threads.slice(0, limit), threads.length >= limit);
    };
    const pageByTime = (request: ApiRequest, threads: readonly Thread[]): object => {
        const before = Date.parse(request.queryParam('before') ?? '');
        const matching = threads
            .filter((channel) => Number.isNaN(before) || archivedAt(channel) < before)
            .toSorted((left, right) => archivedAt(right) - archivedAt(left));
        return page(request, matching);
    };

    return [
        route('GET', '/guilds/:guild/threads/active', (request) => {
            const threads = newestFirst(context.guild(request).id).filter(
                (channel) => !channel.thread.metadata.archived && world.caller.canSee(channel)
            );
            return list(threads, false);
        }),
        route('GET', `${ARCHIVED}/public`, (request) =>
            pageByTime(
                request,
                archivedIn(request).filter((thread) => !isPrivate(thread))
            )
        ),
        route('GET', `${ARCHIVED}/private`, (request) =>
            pageByTime(request, archivedIn(request, 'ManageThreads').filter(isPrivate))
        ),
        route('GET', '/channels/:channel/users/@me/threads/archived/private', (request) => {
            const before = request.queryParam('before');
            const joined = archivedIn(request)
                .filter((channel) => isPrivate(channel) && channel.thread.members.has(world.caller.user.id))
                .filter(({ id }) => before === null || Snowflake.compare(id, before) < 0);
            return page(request, joined);
        })
    ];
}

function isPrivate({ type }: Thread): boolean {
    return type === ChannelType.PrivateThread;
}

function archivedAt({ thread }: Thread): number {
    return Date.parse(thread.metadata.archive_timestamp);
}
