import { HttpStatus } from '@seedcord/utils/internal/http';
import { ChannelType, GatewayDispatchEvents, PermissionFlagsBits, RESTJSONErrorCodes } from 'discord-api-types/v10';

import { requireCategory } from '#src/discord/channelRules';
import { requireChangedOverwrites } from '#src/discord/overwrites';
import { rolePayload } from '#src/discord/payloads';
import { hasAll } from '#src/discord/permissions';
import { Refusal } from '#src/discord/Refusal';
import { compareRoles } from '#src/discord/roles';
import { requestBody } from '#src/discord/spec/requestBody';

import { route } from './Route';

import type { ChannelState, GuildState } from '#src/discord/state';
import type { World } from '#src/discord/World';
import type { Route } from './Route';
import type { RouteContext } from './RouteContext';
import type {
    RESTPatchAPIGuildChannelPositionsJSONBody,
    RESTPatchAPIGuildRolePositionsJSONBody
} from 'discord-api-types/v10';

interface ChannelMove extends Pick<RESTPatchAPIGuildChannelPositionsJSONBody[number], 'position'> {
    readonly channel: ChannelState;
    readonly parentId: string | null;
    readonly parent: ChannelState | undefined;
    readonly changesParent: boolean;
    // the category's overwrites with lock_permissions on
    readonly copied: ChannelState['permission_overwrites'] | undefined;
}

const channelMoves = requestBody<RESTPatchAPIGuildChannelPositionsJSONBody>('PATCH /guilds/{guild_id}/channels');
const roleMoves = requestBody<RESTPatchAPIGuildRolePositionsJSONBody>('PATCH /guilds/{guild_id}/roles');

// on both routes, Discord ignores an id that isn't in the server
export function positionRoutes(context: RouteContext): Route[] {
    const { world } = context;
    return [
        route('PATCH', '/guilds/:guild/channels', (request) => {
            const guild = context.guild(request);
            const moves = request.parse(channelMoves).flatMap((sent): ChannelMove[] => {
                const channel = world.channels.get(sent.id);
                if (channel?.guild_id !== guild.id) return [];
                // Discord ignores parent_id for a category here. PATCH /channels/:channel refuses it
                const wanted = channel.type === ChannelType.GuildCategory ? undefined : sent.parent_id;
                const parentId = wanted === undefined ? channel.parent_id : wanted;
                const parent = world.channels.get(parentId ?? '');
                const copied = sent.lock_permissions ? parent?.permission_overwrites : undefined;
                const changesParent = parentId !== channel.parent_id;
                return [{ position: sent.position, channel, parentId, parent, changesParent, copied }];
            });
            if (moves.filter(({ changesParent }) => changesParent).length > 1) {
                throw new Refusal(
                    HttpStatus.BadRequest,
                    RESTJSONErrorCodes.OnlyOneChannelCanHaveAParentIdModifiedAtATime,
                    'Only one channel can have a parent_id modified at a time'
                );
            }
            // before the first move because Discord refuses the whole request
            for (const move of moves) requireMovable(world, guild, move);
            for (const move of moves) moveChannel(world, move);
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

// https://docs.discord.com/developers/resources/guild#modify-guild-channel-positions
function requireMovable(world: World, guild: GuildState, move: ChannelMove): void {
    requirePlaceable(world, guild, move);
    if (move.copied) requireChangedOverwrites(world, move.channel, move.copied);
}

function requirePlaceable(
    world: World,
    guild: GuildState,
    { channel, parentId, parent, changesParent }: ChannelMove
): void {
    const { caller } = world;
    const canManage = (place: ChannelState): boolean =>
        world.missingIn(place, caller.user.id, ['ManageChannels']).length === 0;
    const canPlace = parent ? canManage(parent) : hasAll(caller.permissions(guild), PermissionFlagsBits.ManageChannels);
    if (!changesParent) {
        if (!canPlace) caller.requireInGuild(guild, 'ManageChannels');
        return;
    }
    requireCategory(world, guild, { type: channel.type, parent_id: parentId });
    const canMove = canManage(channel);
    if (canPlace && canMove) return;
    const lacking = canMove ? parent : channel;
    const needs = `${caller.label} needs ManageChannels in ${lacking ? `#${lacking.name}` : guild.name}.`;
    throw Refusal.missingAccess(caller.explain(needs, ['ManageChannels'], guild));
}

function moveChannel(world: World, { channel, parentId, changesParent, position, copied }: ChannelMove): void {
    if (copied) channel.permission_overwrites = structuredClone(copied);
    if (typeof position === 'number') channel.position = position;
    // without this check, a second entry for the same channel would put it back in its old category
    if (changesParent) channel.parent_id = parentId;
    world.gatewayChannels.emit(GatewayDispatchEvents.ChannelUpdate, channel);
}
