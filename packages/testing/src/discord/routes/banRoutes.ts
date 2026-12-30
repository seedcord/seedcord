import { HttpStatus } from '@seedcord/utils/internal/http';
import { GatewayDispatchEvents, RESTJSONErrorCodes } from 'discord-api-types/v10';

import { Refusal } from '#src/discord/Refusal';
import { requestBody } from '#src/discord/spec/requestBody';

import { pageById } from './pageById';
import { route } from './Route';

import type { ApiRequest } from '#src/discord/ApiRequest';
import type { BanState, GuildState } from '#src/discord/state';
import type { Route } from './Route';
import type { RouteContext } from './RouteContext';
import type { RESTPostAPIGuildBulkBanJSONBody, RESTPutAPIGuildBanJSONBody } from 'discord-api-types/v10';

const BANS = '/guilds/:guild/bans';
const MS_PER_SECOND = 1000;
const PAGE = { fallback: 1000, max: 1000 };

const banBody = requestBody<RESTPutAPIGuildBanJSONBody>('BanUserFromGuildRequest');
const bulkBanBody = requestBody<RESTPostAPIGuildBulkBanJSONBody>('BulkBanUsersRequest');

export function banRoutes(context: RouteContext): Route[] {
    const { world, messages } = context;
    const readable = (request: ApiRequest): GuildState['bans'] => context.auditedGuild(request, 'BanMembers').bans;
    const banned = (request: ApiRequest, bans: GuildState['bans']): BanState => {
        const found = bans.get(world.user(request.param('user')).id);
        if (!found) throw Refusal.unknown('ban');
        return found;
    };
    const ban = (guild: GuildState, userId: string, reason: string | null): void => {
        const user = world.user(userId);
        const member = guild.members.get(user.id);
        if (member) world.caller.requireAbove(guild, member);
        guild.bans.set(user.id, { user, reason });
        world.emit(GatewayDispatchEvents.GuildBanAdd, { guild_id: guild.id, user });
        if (member) world.removeMember(guild, member);
    };
    const deleteRecent = (guild: GuildState, userId: string, seconds: number): void => {
        const since = Date.now() - seconds * MS_PER_SECOND;
        for (const channel of world.channelsOf(guild)) {
            const recent = world
                .messagesIn(channel)
                .filter(({ data }) => data.author.id === userId && Date.parse(data.timestamp) > since);
            messages.removeMany(channel, recent);
        }
    };
    const canBan = (guild: GuildState, userId: string): boolean => {
        const member = guild.members.get(userId);
        return world.users.has(userId) && (!member || world.caller.isAbove(guild, member));
    };

    return [
        route('GET', BANS, (request) =>
            pageById(request, {
                items: readable(request).values(),
                idOf: ({ user }) => user.id,
                size: PAGE,
                takesBefore: true
            })
        ),
        route('GET', `${BANS}/:user`, (request) => banned(request, readable(request))),
        route('PUT', `${BANS}/:user`, (request) => {
            const { delete_message_seconds: seconds } = request.parse(banBody);
            const user = world.user(request.param('user'));
            const guild = context.guild(request, 'BanMembers');
            ban(guild, user.id, request.reason);
            deleteRecent(guild, user.id, seconds ?? 0);
        }),
        route('DELETE', `${BANS}/:user`, (request) => {
            const guild = context.guild(request, 'BanMembers');
            const { user } = banned(request, guild.bans);
            guild.bans.delete(user.id);
            world.emit(GatewayDispatchEvents.GuildBanRemove, { guild_id: guild.id, user });
        }),
        route('POST', '/guilds/:guild/bulk-ban', (request) => {
            const { user_ids: ids, delete_message_seconds: seconds } = request.parse(bulkBanBody);
            const guild = context.guild(request, 'BanMembers', 'ManageGuild');
            const { yes: allowed = [], no: failed = [] } = Object.groupBy(ids, (id) =>
                canBan(guild, id) ? 'yes' : 'no'
            );
            if (allowed.length === 0) {
                throw new Refusal(HttpStatus.BadRequest, RESTJSONErrorCodes.FailedToBanUsers, 'Failed to ban users');
            }
            for (const id of allowed) {
                ban(guild, id, request.reason);
                deleteRecent(guild, id, seconds ?? 0);
            }
            return { banned_users: allowed, failed_users: failed };
        })
    ];
}
