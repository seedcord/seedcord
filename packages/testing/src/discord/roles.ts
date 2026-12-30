import { Snowflake } from '@sapphire/snowflake';

import { Refusal } from './Refusal';

import type { GuildState } from './state';
import type { APIRole, APIRoleColors } from 'discord-api-types/v10';
import type { Except } from 'type-fest';

export type RoleFields = Partial<Except<APIRole, 'permissions'>> & { readonly permissions: bigint };

export const MAX_ROLES = 250;

// the older role is higher when two share a position
export function compareRoles(left: APIRole, right: APIRole): number {
    return left.position - right.position || Snowflake.compare(right.id, left.id);
}

// Discord refuses this for admins as well
export function requireUnmanaged({ name, managed }: APIRole): void {
    if (!managed) return;
    throw Refusal.forbidden(`The role ${name} belongs to a bot. Nobody can give, take, or delete it.`);
}

// several roles can have position 1. compareRoles() then puts the newest one lowest
export function positionBelow(guild: GuildState): number {
    const others = guild.roles.values().filter(({ id }) => id !== guild.id);
    return Math.max(1, Math.min(MAX_ROLES + 1, ...others.map(({ position }) => position)) - 1);
}

export function newRole(role: RoleFields & Pick<APIRole, 'id' | 'name' | 'position'>): APIRole {
    return {
        ...roleColors({}),
        hoist: false,
        managed: false,
        mentionable: false,
        flags: 0,
        ...role,
        permissions: String(role.permissions)
    };
}

export function roleColors({
    primary_color: primary = 0,
    secondary_color: secondary = null,
    tertiary_color: tertiary = null
}: Partial<APIRoleColors>): Pick<APIRole, 'color' | 'colors'> {
    return {
        // eslint-disable-next-line @typescript-eslint/no-deprecated -- Discord still sends the old field
        color: primary,
        colors: { primary_color: primary, secondary_color: secondary, tertiary_color: tertiary }
    };
}
