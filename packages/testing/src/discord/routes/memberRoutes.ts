import { HttpStatus } from '@seedcord/utils/internal/http';
import { RESTJSONErrorCodes } from 'discord-api-types/v10';

import { membersNamed } from '#src/discord/membersNamed';
import { memberPayload, voiceStatePayload } from '#src/discord/payloads';
import { guildPermissions, isAdmin, isVoice } from '#src/discord/permissions';
import { Refusal } from '#src/discord/Refusal';
import { requireUnmanaged } from '#src/discord/roles';
import { requestBody } from '#src/discord/spec/requestBody';
import { trimmed } from '#src/discord/spec/trimmed';

import { pageById } from './pageById';
import { route } from './Route';

import type { ApiRequest } from '#src/discord/ApiRequest';
import type { PermissionName } from '#src/discord/permissions';
import type { GuildState, MemberState } from '#src/discord/state';
import type { World } from '#src/discord/World';
import type { Route } from './Route';
import type { RouteContext } from './RouteContext';
import type { APIRole, RESTPatchAPIGuildMemberJSONBody } from 'discord-api-types/v10';

const MAX_TIMEOUT_MS = 28 * 24 * 60 * 60 * 1000;
const PAGE = { fallback: 1, max: 1000 };
const MEMBER = '/guilds/:guild/members/:user';

export const memberBody = trimmed(
    requestBody<RESTPatchAPIGuildMemberJSONBody>('PATCH /guilds/{guild_id}/members/{user_id}'),
    'nick'
).transform((body) => (body.nick === '' ? { ...body, nick: null } : body));

export function memberRoutes(context: RouteContext): Route[] {
    const { world } = context;
    const setRoles = (request: ApiRequest, change: (roles: Set<string>, id: string) => void): undefined => {
        const member = context.member(request);
        const guild = context.guild(request, 'ManageRoles');
        const role = world.role(guild, request.param('role'));
        // Discord answers this for @everyone, although every member has that role
        if (role.id === guild.id) throw Refusal.unknown('role');
        requireAssignable(world, guild, role);
        const roles = new Set(member.roles);
        change(roles, role.id);
        member.roles = [...roles];
        world.emitMemberUpdate(guild, member);
    };

    return [
        route('GET', '/guilds/:guild/members', (request) => {
            world.caller.requireMembersIntent();
            const items = context.guild(request).members.values();
            return pageById(request, { items, idOf: ({ user }) => user.id, size: PAGE }).map(memberPayload);
        }),
        route('GET', '/guilds/:guild/members/search', (request) => {
            const found = membersNamed(context.guild(request), request.queryParam('query') ?? '');
            return found.slice(0, request.limit(PAGE)).map(memberPayload);
        }),
        route('GET', MEMBER, (request) => memberPayload(context.member(request))),
        route('PATCH', MEMBER, (request) => {
            const guild = context.guild(request);
            const member = context.member(request);
            const body = request.parse(memberBody);
            const changes = changesTo(world, guild, member, body);
            requireVoiceAllowed(world, guild, member, body);
            Object.assign(member, changes);
            world.emitMemberUpdate(guild, member);
            if (body.channel_id !== undefined) world.moveVoice(guild, member, body.channel_id);
            else if ('mute' in changes || 'deaf' in changes) world.emitVoiceState(guild, member);
            const shown = memberPayload(member);
            if (request.param('user') !== '@me') return shown;
            return { ...shown, banner: null, permissions: String(guildPermissions(guild, member)) };
        }),
        route('DELETE', MEMBER, (request) => {
            const member = context.member(request);
            const guild = context.guild(request, 'KickMembers');
            world.caller.requireAbove(guild, member);
            world.removeMember(guild, member);
        }),
        route('PUT', `${MEMBER}/roles/:role`, (request) => setRoles(request, (roles, id) => roles.add(id))),
        route('DELETE', `${MEMBER}/roles/:role`, (request) => setRoles(request, (roles, id) => roles.delete(id))),
        route('GET', '/guilds/:guild/voice-states/:user', (request) => {
            const guild = context.guild(request);
            const member = context.member(request);
            if (!guild.voice.has(member.user.id)) throw Refusal.unknown('voiceState');
            return { ...voiceStatePayload(guild, member), guild_id: guild.id };
        })
    ];
}

function changesTo(
    world: World,
    guild: GuildState,
    member: MemberState,
    body: RESTPatchAPIGuildMemberJSONBody
): Partial<MemberState> {
    const { nick, communication_disabled_until: until, mute, deaf } = body;
    // Discord ignores @everyone here. discord.js sends it because every member has it in its cache
    const roles = body.roles?.filter((id) => id !== guild.id);
    if (nick !== undefined) {
        const isSelf = member.user.id === world.caller.user.id;
        world.caller.requireInGuild(guild, isSelf ? 'ChangeNickname' : 'ManageNicknames');
        if (!isSelf) world.caller.requireAbove(guild, member);
    }
    if (until !== undefined) {
        world.caller.requireInGuild(guild, 'ModerateMembers');
        world.caller.requireAbove(guild, member);
        if (until !== null) requireTimeoutAllowed(guild, member, until);
    }
    if (roles) {
        world.caller.requireInGuild(guild, 'ManageRoles');
        const changed = new Set(roles).symmetricDifference(new Set(member.roles));
        for (const id of changed) requireAssignable(world, guild, world.role(guild, id));
    }
    return {
        ...(nick !== undefined && { nick }),
        ...(until !== undefined && { communication_disabled_until: until }),
        ...(roles && { roles }),
        ...(typeof mute === 'boolean' && { mute }),
        ...(typeof deaf === 'boolean' && { deaf })
    };
}

function requireAssignable(world: World, guild: GuildState, role: APIRole): void {
    world.caller.requireAboveRole(guild, role);
    requireUnmanaged(role);
}

function requireVoiceAllowed(
    world: World,
    guild: GuildState,
    { user }: MemberState,
    { mute, deaf, channel_id: channelId }: RESTPatchAPIGuildMemberJSONBody
): void {
    const needs: PermissionName[] = [];
    if (typeof mute === 'boolean') needs.push('MuteMembers');
    if (typeof deaf === 'boolean') needs.push('DeafenMembers');
    if (channelId !== undefined) needs.push('MoveMembers');
    if (needs.length === 0) return;
    world.caller.requireInGuild(guild, ...needs);
    if (!guild.voice.has(user.id)) {
        const code = RESTJSONErrorCodes.TargetUserIsNotConnectedToVoice;
        throw new Refusal(HttpStatus.BadRequest, code, 'Target user is not connected to voice.');
    }
    if (typeof channelId !== 'string') return;
    const channel = world.channel(channelId);
    if (channel.guild_id !== guild.id) throw Refusal.unknown('channel');
    if (!isVoice(channel)) throw Refusal.wrongChannelType();
    world.caller.requireInChannel(channel, 'Connect');
}

function requireTimeoutAllowed(guild: GuildState, member: MemberState, until: string): void {
    if (Date.parse(until) - Date.now() > MAX_TIMEOUT_MS) {
        throw Refusal.invalidField(
            'communication_disabled_until',
            'GUILD_MEMBER_TIMEOUT_TOO_LONG',
            'A timeout can last 28 days at most.'
        );
    }
    if (isAdmin(guildPermissions(guild, member))) {
        throw Refusal.forbidden(`${member.user.username} is an admin. Nobody can time out an admin.`);
    }
}
