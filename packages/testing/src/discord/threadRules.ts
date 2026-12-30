import { ChannelType } from 'discord-api-types/v10';

import { Refusal } from './Refusal';

import type { ChannelState } from './state';
import type { World } from './World';
import type { RESTPatchAPIChannelJSONBody } from 'discord-api-types/v10';

export type ThreadAction = 'send' | 'edit' | 'react' | 'delete' | 'pin' | 'command';

// https://docs.discord.com/developers/topics/threads#locked-threads
const NEEDS: Readonly<Record<ThreadAction, { readonly active: boolean; readonly unlocked: boolean }>> = {
    // a new message makes an archived thread active again
    send: { active: false, unlocked: true },
    edit: { active: true, unlocked: true },
    react: { active: true, unlocked: false },
    delete: { active: true, unlocked: false },
    pin: { active: true, unlocked: false },
    command: { active: true, unlocked: false }
};

export function threadBlocks(
    world: World,
    channel: ChannelState,
    userId: string,
    action: ThreadAction
): 'archived' | 'locked' | undefined {
    if (!channel.thread) return undefined;
    const { archived, locked } = channel.thread.metadata;
    if (archived && NEEDS[action].active) return 'archived';
    const isModerator = world.missingIn(channel, userId, ['ManageThreads']).length === 0;
    return locked && !isModerator && NEEDS[action].unlocked ? 'locked' : undefined;
}

export function requireOpenThread(world: World, channel: ChannelState, action: ThreadAction): void {
    const blocked = threadBlocks(world, channel, world.caller.user.id, action);
    if (blocked === 'archived') throw Refusal.threadArchived();
    if (blocked === 'locked') throw Refusal.threadLocked(world.caller.label);
}

export function notInPrivateThread(person: string, { type, name }: ChannelState): string | undefined {
    if (type !== ChannelType.PrivateThread) return undefined;
    return `${person} isn't in the private thread #${name}. Someone has to add or ping them there first.`;
}

const CREATOR_CHANGES = new Set(['name', 'archived', 'auto_archive_duration', 'applied_tags']);

// https://docs.discord.com/developers/topics/threads#editing-%26-deleting-threads
export function requireThreadChange(world: World, channel: ChannelState, body: RESTPatchAPIChannelJSONBody): void {
    if (!channel.thread) return;
    const { metadata, owner_id: ownerId } = channel.thread;
    const changed = Object.keys(body);
    const onlyReopens = changed.length === 1 && body.archived === false;
    const isCreatorChange = ownerId === world.caller.user.id && changed.every((field) => CREATOR_CHANGES.has(field));
    const needsModerator = metadata.locked === true || !(onlyReopens || isCreatorChange);
    world.caller.requireInChannel(channel, needsModerator ? 'ManageThreads' : 'SendMessagesInThreads');
    if (metadata.archived && body.archived !== false) throw Refusal.threadArchived();
}

const { AnnouncementThread, PrivateThread, PublicThread } = ChannelType;

const THREAD_TYPES: Partial<Record<ChannelType, readonly ChannelType[]>> = {
    [ChannelType.GuildText]: [PublicThread, PrivateThread],
    [ChannelType.GuildAnnouncement]: [AnnouncementThread],
    [ChannelType.GuildForum]: [PublicThread],
    [ChannelType.GuildMedia]: [PublicThread]
};

export function requireThreadType(parent: ChannelState, type: ChannelType): void {
    if (THREAD_TYPES[parent.type]?.includes(type) !== true) throw Refusal.wrongChannelType();
}
