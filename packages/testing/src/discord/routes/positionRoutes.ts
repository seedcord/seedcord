import { ChannelType, GatewayDispatchEvents } from 'discord-api-types/v10';

import { requireCategory } from '#src/discord/channelRules';
import { requireChangedOverwrites } from '#src/discord/overwrites';
import { rolePayload } from '#src/discord/payloads';
import { Refusal } from '#src/discord/Refusal';
import { compareRoles } from '#src/discord/roles';
import { requestBody } from '#src/discord/spec/requestBody';

import { route } from './Route';

import type { GuildState } from '#src/discord/state';
import type { World } from '#src/discord/World';
import type { Route } from './Route';
import type { RouteContext } from './RouteContext';
import type {
    RESTPatchAPIGuildChannelPositionsJSONBody,
    RESTPatchAPIGuildRolePositionsJSONBody
} from 'discord-api-types/v10';

type ChannelMove = RESTPatchAPIGuildChannelPositionsJSONBody[number];

const channelMoves = requestBody<RESTPatchAPIGuildChannelPositionsJSONBody>('PATCH /guilds/{guild_id}/channels');
const roleMoves = requestBody<RESTPatchAPIGuildRolePositionsJSONBody>('PATCH /guilds/{guild_id}/roles');

// on both routes, Discord ignores an id that isn't in the server
export function positionRoutes(context: RouteContext): Route[] {
    const { world } = context;
    return [
        route('PATCH', '/guilds/:guild/channels', (request) => {
            const guild = context.guild(request, 'ManageChannels');
            for (const move of request.parse(channelMoves)) moveChannel(world, guild, move);
        }),
        route('PATCH', '/guilds/:guild/roles', (request) => {
            const guild = context.guild(request, 'ManageRoles');
            const wanted = new Map(request.parse(roleMoves).map(({ id, position }) => [id, position]));
            const roles = guild.roles
                .values()
                .filter(({ id }) => id !== guild.id)
                .toArray()
                .toSorted(compareRoles);
            const moved = roles
                .map((role) => ({ ...role, position: wanted.get(role.id) ?? role.position }))
                .toSorted(compareRoles);
            // discord.js sends every role, even the ones that the bot can't move
            const outOfReach = roles.filter((role) => !world.caller.isAboveRole(guild, role));
            const highest = moved.slice(moved.length - outOfReach.length);
            if (highest.some(({ id }, index) => id !== outOfReach[index]?.id)) {
                throw Refusal.roleTooLow(world.caller.label);
            }

            for (const [index, { id }] of moved.entries()) {
                const role = world.role(guild, id);
                if (role.position === index + 1) continue;
                role.position = index + 1;
                world.emitRoleUpdate(guild, role);
            }
            return guild.roles.values().map(rolePayload).toArray();
        })
    ];
}

function moveChannel(world: World, guild: GuildState, move: ChannelMove): void {
    const { id, position, lock_permissions: takesPermissions } = move;
    const channel = world.channels.get(id);
    if (channel?.guild_id !== guild.id) return;
    // Discord ignores parent_id for a category here. PATCH /channels/:channel refuses it
    const parentId =
        move.parent_id === undefined || channel.type === ChannelType.GuildCategory ? channel.parent_id : move.parent_id;
    if (parentId !== channel.parent_id) requireCategory(world, guild, { type: channel.type, parent_id: parentId });
    const parent = world.channels.get(parentId ?? '');
    if (takesPermissions && parent) {
        requireChangedOverwrites(world, channel, parent.permission_overwrites);
        channel.permission_overwrites = structuredClone(parent.permission_overwrites);
    }
    if (typeof position === 'number') channel.position = position;
    channel.parent_id = parentId;
    world.gatewayChannels.emit(GatewayDispatchEvents.ChannelUpdate, channel);
}
