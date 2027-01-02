import { inspect } from 'node:util';

import { SeedcordErrorCode } from '@seedcord/errors';
import { SeedcordTypeError } from '@seedcord/errors/internal';
import { ChannelType, OverwriteType, PermissionFlagsBits } from 'discord-api-types/v10';

import { requireList } from './requireList';

import type { ChannelState, GuildState, MemberState } from './state';

/** The name of a Discord permission, like `'BanMembers'`. */
export type PermissionName = keyof typeof PermissionFlagsBits;

/** A permission's name, or its value from discord.js, like `PermissionFlagsBits.BanMembers`. */
export type PermissionInput = PermissionName | bigint;

export const NO_PERMISSIONS = 0n;
const ALL = union(Object.values(PermissionFlagsBits));

// ManageGuildExpressions also has an old name with the same bit. the map keeps the new one because it comes later
const NAME_OF_BIT = new Map(
    // justified: Object.keys types every key as a string
    (Object.keys(PermissionFlagsBits) as PermissionName[]).map((name) => [PermissionFlagsBits[name], name])
);

// what @everyone can do in a server that someone just made
export const EVERYONE_PERMISSIONS: readonly PermissionName[] = [
    'ViewChannel',
    'CreateInstantInvite',
    'ChangeNickname',
    'SendMessages',
    'SendMessagesInThreads',
    'CreatePublicThreads',
    'CreatePrivateThreads',
    'EmbedLinks',
    'AttachFiles',
    'AddReactions',
    'UseExternalEmojis',
    'UseExternalStickers',
    'ReadMessageHistory',
    'UseApplicationCommands',
    'UseExternalApps',
    'SendVoiceMessages',
    'SendPolls',
    'Connect',
    'Speak',
    'Stream',
    'UseVAD',
    'UseSoundboard',
    'UseExternalSounds',
    'UseEmbeddedActivities',
    'RequestToSpeak'
];

export const DM_PERMISSIONS = bitsOf([
    'ViewChannel',
    'SendMessages',
    'EmbedLinks',
    'AttachFiles',
    'ReadMessageHistory',
    'AddReactions',
    'UseExternalEmojis',
    'MentionEveryone',
    'PinMessages'
]);

// a timed out member keeps these two
const TIMED_OUT = PermissionFlagsBits.ViewChannel | PermissionFlagsBits.ReadMessageHistory;

function union(all: readonly bigint[]): bigint {
    return all.reduce((bits, more) => bits | more, NO_PERMISSIONS);
}

export function bitsOf(permissions: readonly PermissionInput[]): bigint {
    requireList('permissions', permissions, "['BanMembers']");
    return union(
        permissions.map((permission) => {
            if (typeof permission === 'bigint') return permission;
            // check for a list first, otherwise Object.hasOwn() accepts ['BanMembers'] as a name
            const isName = !Array.isArray(permission) && Object.hasOwn(PermissionFlagsBits, permission);
            if (isName) return PermissionFlagsBits[permission];
            throw new SeedcordTypeError(SeedcordErrorCode.TestingSetupInvalid, [
                `Discord doesn't have a permission called ${inspect(permission)}. Pass a name from PermissionFlagsBits, like 'BanMembers'.`
            ]);
        })
    );
}

export function hasAll(held: bigint, wanted: bigint): boolean {
    return (held & wanted) === wanted;
}

export function isAdmin(held: bigint): boolean {
    return hasAll(held, PermissionFlagsBits.Administrator);
}

export function namesOf(bits: bigint): PermissionName[] {
    return NAME_OF_BIT.entries()
        .filter(([bit]) => hasAll(bits, bit))
        .map(([, name]) => name)
        .toArray();
}

// https://docs.discord.com/developers/topics/permissions has the same two steps in pseudocode
export function guildPermissions(guild: GuildState, member: MemberState): bigint {
    if (member.user.id === guild.ownerId) return ALL;
    const roles = [guild.id, ...member.roles].flatMap((id) => guild.roles.get(id) ?? []);
    const bits = union(roles.map((role) => BigInt(role.permissions)));
    if (isAdmin(bits)) return ALL;
    return timeoutEnd(member) ? bits & TIMED_OUT : bits;
}

export function channelPermissions(guild: GuildState, member: MemberState, channel: ChannelState): bigint {
    const bits = withOverwrites(guild, member, channel);
    if (bits === ALL) return ALL;
    // https://docs.discord.com/developers/topics/permissions#implicit-permissions
    if (!hasAll(bits, PermissionFlagsBits.ViewChannel)) return NO_PERMISSIONS;
    if (isShutOut(channel, bits)) return PermissionFlagsBits.ViewChannel;
    return timeoutEnd(member) ? bits & TIMED_OUT : bits;
}

// on Discord, a member without Connect only has ViewChannel in a voice channel
export function isShutOut(channel: ChannelState, held: bigint): boolean {
    return isVoice(channel) && !hasAll(held, PermissionFlagsBits.Connect);
}

// the result can include permissions that the member can't use because they can't see the channel, can't join it, or are
// timed out
export function withOverwrites(
    guild: GuildState,
    member: MemberState,
    { permission_overwrites: overwrites }: ChannelState
): bigint {
    let bits = guildPermissions(guild, member);
    if (bits === ALL) return ALL;

    const apply = (matching: ChannelState['permission_overwrites']): void => {
        const deny = union(matching.map((overwrite) => BigInt(overwrite.deny)));
        const allow = union(matching.map((overwrite) => BigInt(overwrite.allow)));
        bits = (bits & ~deny) | allow;
    };
    apply(overwrites.filter(({ id }) => id === guild.id));
    apply(overwrites.filter(({ id, type }) => type === OverwriteType.Role && member.roles.includes(id)));
    apply(overwrites.filter(({ id, type }) => type === OverwriteType.Member && id === member.user.id));
    return bits;
}

export function timeoutEnd({ communication_disabled_until: until }: MemberState): Date | null {
    return until !== null && Date.parse(until) > Date.now() ? new Date(until) : null;
}

const THREADS: ReadonlySet<ChannelType> = new Set([
    ChannelType.PublicThread,
    ChannelType.PrivateThread,
    ChannelType.AnnouncementThread
]);

export function isThread(channel: Pick<ChannelState, 'type'>): boolean {
    return THREADS.has(channel.type);
}

export function isDm({ type }: ChannelState): boolean {
    return type === ChannelType.DM;
}

export function isVoice({ type }: ChannelState): boolean {
    return type === ChannelType.GuildVoice || type === ChannelType.GuildStageVoice;
}

// for the error that a failed test shows
export function describeMissing(needs: string, member: MemberState | undefined): string {
    const end = member && timeoutEnd(member);
    if (!end) return needs;
    const { username } = member.user;
    return `${needs} ${username} is timed out until ${end.toISOString()}, which takes away most permissions.`;
}

export function sendPermission(channel: ChannelState): PermissionName {
    return isThread(channel) ? 'SendMessagesInThreads' : 'SendMessages';
}
