import { ChannelType, GatewayDispatchEvents, InviteType, PermissionFlagsBits } from 'discord-api-types/v10';
import isMatch from 'es-toolkit/compat/isMatch';

import { requireAtMost } from '#src/discord/channelRules';
import { findInvite, workingInvites } from '#src/discord/invites';
import { guildCounts } from '#src/discord/payloads';
import { hasAll } from '#src/discord/permissions';
import { Refusal } from '#src/discord/Refusal';
import { requestBody } from '#src/discord/spec/requestBody';

import { route } from './Route';

import type { ApiRequest } from '#src/discord/ApiRequest';
import type { GuildState, InviteState } from '#src/discord/state';
import type { World } from '#src/discord/World';
import type { Route } from './Route';
import type { RouteContext } from './RouteContext';
import type { RESTPostAPIChannelInviteJSONBody } from 'discord-api-types/v10';

const ONE_DAY_IN_SECONDS = 24 * 60 * 60;
const MAX_AGE_IN_SECONDS = 7 * ONE_DAY_IN_SECONDS;
const MS_PER_SECOND = 1000;
const CODE_LENGTH = 8;

const inviteBody = requestBody<RESTPostAPIChannelInviteJSONBody>('CreateGuildInviteRequest');

export function inviteRoutes(context: RouteContext): Route[] {
    const { world } = context;
    const showUses = (invite: InviteState): object => ({
        ...invitePayload(world, invite),
        id: invite.id,
        created_at: invite.createdAt,
        max_age: invite.maxAge,
        max_uses: invite.maxUses,
        temporary: invite.temporary,
        uses: invite.uses
    });
    const canManage = (guild: GuildState): boolean =>
        hasAll(world.caller.permissions(guild), PermissionFlagsBits.ManageGuild);
    const find = (request: ApiRequest): InviteState => {
        const invite = findInvite(world, request.param('code'));
        if (!invite) throw Refusal.unknown('invite');
        return invite;
    };

    return [
        route('POST', '/channels/:channel/invites', (request) => {
            const channel = context.channel(request, 'CreateInstantInvite');
            const guild = world.requireGuildOf(channel);
            if (channel.type === ChannelType.GuildCategory) throw Refusal.unknown('channel');
            const body = request.parse(inviteBody);
            const age = body.max_age ?? ONE_DAY_IN_SECONDS;
            requireAtMost('max_age', age, MAX_AGE_IN_SECONDS);
            const options = { maxAge: age, maxUses: body.max_uses ?? 0, temporary: body.temporary ?? false };
            const same = workingInvites(world).find((invite) => isMatch(invite, { ...options, channelId: channel.id }));
            if (same && !body.unique) return showUses(same);
            const invite: InviteState = {
                ...options,
                id: world.newId(),
                code: crypto.randomUUID().slice(0, CODE_LENGTH),
                channelId: channel.id,
                guildId: guild.id,
                inviter: world.caller.user,
                createdAt: new Date().toISOString(),
                // 0 seconds means that the invite never expires
                expiresAt: age === 0 ? null : new Date(Date.now() + age * MS_PER_SECOND).toISOString(),
                uses: 0
            };
            world.invites.set(invite.code, invite);
            world.emit(GatewayDispatchEvents.InviteCreate, { ...showUses(invite), channel_id: channel.id });
            return showUses(invite);
        }),
        route('GET', '/channels/:channel/invites', (request) => {
            const channel = context.channel(request, 'ManageChannels');
            return workingInvites(world)
                .filter(({ channelId }) => channelId === channel.id)
                .map(showUses);
        }),
        route('GET', '/guilds/:guild/invites', (request) => {
            const guild = context.auditedGuild(request, 'ManageGuild');
            const show = canManage(guild) ? showUses : (invite: InviteState): object => invitePayload(world, invite);
            return workingInvites(world)
                .filter(({ guildId }) => guildId === guild.id)
                .map(show);
        }),
        route('GET', '/invites/:code', (request) => {
            const invite = find(request);
            const hasCounts = request.queryParam('with_counts') === 'true';
            return {
                ...invitePayload(world, invite),
                ...(hasCounts && guildCounts(world.guild(invite.guildId)))
            };
        }),
        route('DELETE', '/invites/:code', (request) => {
            const invite = find(request);
            const { code, channelId, guildId } = invite;
            if (!canManage(world.guild(guildId))) {
                world.caller.requireInChannel(world.channel(channelId), 'ManageChannels');
            }
            world.invites.delete(code);
            world.emit(GatewayDispatchEvents.InviteDelete, { code, channel_id: channelId, guild_id: guildId });
            return invitePayload(world, invite);
        })
    ];
}

function invitePayload(world: World, { code, channelId, guildId, inviter, expiresAt }: InviteState): object {
    const channel = world.channel(channelId);
    const guild = world.guild(guildId);
    return {
        type: InviteType.Guild,
        code,
        guild_id: guild.id,
        guild: { id: guild.id, name: guild.name, icon: null, description: null, features: [] },
        channel: { id: channel.id, name: channel.name, type: channel.type },
        inviter,
        expires_at: expiresAt
    };
}
