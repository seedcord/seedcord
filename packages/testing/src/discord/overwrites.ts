import { HttpStatus } from '@seedcord/utils/internal/http';
import { ChannelType, GatewayDispatchEvents, PermissionFlagsBits, RESTJSONErrorCodes } from 'discord-api-types/v10';
import { sortBy } from 'es-toolkit/array/sortBy';
import { isEqual } from 'es-toolkit/predicate/isEqual';

import { guildPermissions, hasAll, isAdmin, isThread, namesOf, NO_PERMISSIONS } from './permissions';
import { Refusal } from './Refusal';

import type { ChannelState, GuildState } from './state';
import type { World } from './World';

type Overwrites = ChannelState['permission_overwrites'];
type Overwrite = Overwrites[number];

const { ManageRoles } = PermissionFlagsBits;

// https://docs.discord.com/developers/resources/guild#create-guild-channel
export function requireNewOverwrites(world: World, guild: GuildState, overwrites: Overwrites): void {
    const held = world.caller.permissions(guild);
    const wanted = touchedBy(overwrites);
    if (hasAll(wanted, ManageRoles) && !isAdmin(held)) {
        throw Refusal.forbidden('Only an admin can set ManageRoles in the overwrites of a new channel.');
    }
    requireHeld(world, wanted, held);
}

// https://docs.discord.com/developers/resources/channel#edit-channel-permissions
export function requireChangedOverwrites(world: World, channel: ChannelState, overwrites: Overwrites): void {
    const guild = world.requireGuildOf(channel);
    world.caller.requireInChannel(channel, 'ManageRoles');
    const member = world.caller.member(guild);
    const canSetAny = channel.permission_overwrites
        .filter(({ id }) => id === member.user.id || member.roles.includes(id))
        .some(({ allow }) => hasAll(BigInt(allow), ManageRoles));
    if (canSetAny) return;
    const changed = overwrites.filter((next) => !channel.permission_overwrites.some((old) => isEqual(old, next)));
    const parent = world.channels.get(channel.parent_id ?? '');
    const inParent = parent ? world.permissionsIn(parent, member.user.id) : NO_PERMISSIONS;
    requireHeld(world, touchedBy(changed), guildPermissions(guild, member) | inParent);
}

export function requireOverwriteTarget(world: World, channel: ChannelState, { id }: Pick<Overwrite, 'id'>): void {
    const { name, roles, members } = world.requireGuildOf(channel);
    if (roles.has(id) || members.has(id)) return;
    const code = RESTJSONErrorCodes.UnknownPermissionOverwrite;
    const hint = `${name} doesn't have a role or a member with the id ${id}.`;
    throw new Refusal(HttpStatus.NotFound, code, 'Unknown Overwrite', { hint });
}

// don't call this for a PATCH. Discord only copies a category's change to its synced channels after a PUT or a DELETE
export function setOverwrites(world: World, channel: ChannelState, overwrites: Overwrites): void {
    if (isThread(channel)) {
        throw Refusal.wrongChannelType('A thread uses the permissions of its parent channel. Change them there.');
    }
    const inOrder = (list: Overwrites): Overwrites => sortBy(list, ['id']);
    const before = inOrder(channel.permission_overwrites);
    const synced = world.channels
        .values()
        .filter(
            ({ parent_id: parentId, permission_overwrites: own }) =>
                channel.type === ChannelType.GuildCategory && parentId === channel.id && isEqual(inOrder(own), before)
        );
    for (const changed of [channel, ...synced]) {
        changed.permission_overwrites = structuredClone(overwrites);
        world.gatewayChannels.emit(GatewayDispatchEvents.ChannelUpdate, changed);
    }
}

function touchedBy(overwrites: Overwrites): bigint {
    return overwrites.reduce((bits, { allow, deny }) => bits | BigInt(allow) | BigInt(deny), NO_PERMISSIONS);
}

function requireHeld({ caller }: World, wanted: bigint, held: bigint): void {
    const beyond = namesOf(wanted & ~held);
    if (beyond.length === 0) return;
    throw Refusal.forbidden(
        `${caller.label} needs ${beyond.join(', ')} because an overwrite can't change a permission that they don't have.`
    );
}
