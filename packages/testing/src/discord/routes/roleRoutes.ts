import { HttpStatus } from '@seedcord/utils/internal/http';
import { GatewayDispatchEvents, RESTJSONErrorCodes } from 'discord-api-types/v10';
import { omit } from 'es-toolkit/object/omit';

import { rolePayload } from '#src/discord/payloads';
import { hasAll } from '#src/discord/permissions';
import { Refusal } from '#src/discord/Refusal';
import { MAX_ROLES, requireUnmanaged, roleColors } from '#src/discord/roles';
import { requestBody } from '#src/discord/spec/requestBody';
import { trimmedName } from '#src/discord/spec/trimmed';

import { route } from './Route';

import type { ApiRequest } from '#src/discord/ApiRequest';
import type { RoleFields } from '#src/discord/roles';
import type { GuildState } from '#src/discord/state';
import type { World } from '#src/discord/World';
import type { Route } from './Route';
import type { RouteContext } from './RouteContext';
import type { APIRole, RESTPostAPIGuildRoleJSONBody } from 'discord-api-types/v10';
import type { Except } from 'type-fest';

const ROLES = '/guilds/:guild/roles';
const MISSING_GUILD_FEATURE = 670_006; // discord-api-types doesn't have this code

export type RoleData = Pick<RESTPostAPIGuildRoleJSONBody, 'color' | 'colors' | 'hoist' | 'mentionable'>;

export const roleBody = trimmedName(requestBody<RESTPostAPIGuildRoleJSONBody>('CreateRoleRequest'));

export function roleFields({
    name,
    color,
    colors,
    hoist,
    mentionable
}: Except<RESTPostAPIGuildRoleJSONBody, 'permissions'>): Partial<Except<RoleFields, 'permissions'>> {
    if (typeof (colors?.secondary_color ?? colors?.tertiary_color) === 'number') {
        throw new Refusal(HttpStatus.Forbidden, MISSING_GUILD_FEATURE, 'Missing guild feature', {
            hint: 'Only a boosted server can have roles with more than one color. A test server never has boosts.'
        });
    }
    const primary = colors?.primary_color ?? color;
    return {
        ...(typeof name === 'string' && { name }),
        ...(typeof primary === 'number' && roleColors({ ...colors, primary_color: primary })),
        ...(typeof hoist === 'boolean' && { hoist }),
        ...(typeof mentionable === 'boolean' && { mentionable })
    };
}

export function roleRoutes(context: RouteContext): Route[] {
    const { world } = context;
    const fieldsIn = (guild: GuildState, request: ApiRequest): Partial<RoleFields> => {
        const { permissions, ...data } = request.parse(roleBody);
        const wanted = BigInt(permissions ?? 0);
        if (!hasAll(world.caller.permissions(guild), wanted)) {
            throw Refusal.forbidden(
                `${world.caller.label} can only give a role the permissions that they have themselves.`
            );
        }
        return {
            ...(permissions !== undefined && { permissions: wanted }),
            ...roleFields(data)
        };
    };
    const changeable = (request: ApiRequest): { guild: GuildState; role: APIRole } => {
        const guild = context.guild(request, 'ManageRoles');
        const role = world.role(guild, request.param('role'));
        world.caller.requireAboveRole(guild, role);
        return { guild, role };
    };

    return [
        route('GET', ROLES, (request) => context.guild(request).roles.values().map(rolePayload).toArray()),
        // keep this above the :role route because that one also matches this path
        route('GET', `${ROLES}/member-counts`, (request) => {
            const guild = context.guild(request);
            const held = guild.members
                .values()
                .flatMap(({ roles }) => roles)
                .toArray();
            const counts = guild.roles.keys().map((id) => [id, held.filter((role) => role === id).length] as const);
            return omit(Object.fromEntries(counts), [guild.id]);
        }),
        route('GET', `${ROLES}/:role`, (request) =>
            rolePayload(world.role(context.guild(request), request.param('role')))
        ),
        route('POST', ROLES, (request) => {
            const guild = context.guild(request, 'ManageRoles');
            if (guild.roles.size >= MAX_ROLES) {
                throw Refusal.tooMany(RESTJSONErrorCodes.MaximumNumberOfGuildRolesReached, 'roles', MAX_ROLES);
            }
            const everyone = BigInt(world.role(guild, guild.id).permissions);
            return rolePayload(world.addRole(guild, { permissions: everyone, ...fieldsIn(guild, request) }));
        }),
        route('PATCH', `${ROLES}/:role`, (request) => {
            const { guild, role } = changeable(request);
            const { permissions, ...fields } = fieldsIn(guild, request);
            Object.assign(role, fields, permissions !== undefined && { permissions: String(permissions) });
            world.emitRoleUpdate(guild, role);
            return rolePayload(role);
        }),
        route('DELETE', `${ROLES}/:role`, (request) => {
            const { guild, role } = changeable(request);
            if (role.id === guild.id) {
                throw new Refusal(HttpStatus.BadRequest, RESTJSONErrorCodes.InvalidRole, 'Invalid Role');
            }
            requireUnmanaged(role);
            removeRole(world, guild, role.id);
        })
    ];
}

function removeRole(world: World, guild: GuildState, roleId: string): void {
    guild.roles.delete(roleId);
    for (const member of guild.members.values()) member.roles = member.roles.filter((id) => id !== roleId);
    for (const channel of world.channelsOf(guild)) {
        const kept = channel.permission_overwrites.filter(({ id }) => id !== roleId);
        if (kept.length === channel.permission_overwrites.length) continue;
        channel.permission_overwrites = kept;
        world.gatewayChannels.emit(GatewayDispatchEvents.ChannelUpdate, channel);
    }
    world.emit(GatewayDispatchEvents.GuildRoleDelete, { guild_id: guild.id, role_id: roleId });
}
