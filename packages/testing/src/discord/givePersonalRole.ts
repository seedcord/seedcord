import { positionBelow } from './roles';

import type { GuildState, MemberState } from './state';
import type { World } from './World';
import type { APIRole } from 'discord-api-types/v10';

export function givePersonalRole(world: World, guild: GuildState, member: MemberState, permissions: bigint): APIRole {
    const { id, username } = member.user;
    // reset because someone who leaves and joins again loses their old permissions
    const old = guild.roles.get(guild.personalRoles.get(id) ?? '');
    if (old) {
        old.permissions = String(permissions);
        world.emitRoleUpdate(guild, old);
    }
    const name = `${username}'s permissions`;
    const role = old ?? world.addRole(guild, { name, permissions, position: positionBelow(guild) });
    guild.personalRoles.set(id, role.id);
    member.roles.push(role.id);
    return role;
}
