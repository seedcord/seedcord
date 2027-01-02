import { HttpStatus } from '@seedcord/utils/internal/http';
import { ChannelFlags, ChannelType, PermissionFlagsBits, RESTJSONErrorCodes } from 'discord-api-types/v10';

import { countCharacters, tooHigh, tooLong } from './limits';
import { hasAll, withOverwrites } from './permissions';
import { Refusal } from './Refusal';

import type { ChannelState, GuildState } from './state';
import type { World } from './World';
import type { RESTPatchAPIChannelJSONBody } from 'discord-api-types/v10';

const MAX_TOPIC = 1024;
const MAX_VOICE_USERS = 99;
const MAX_BITRATE = 96_000; // boosts raise this on Discord
const MAX_IN_CATEGORY = 50;
const TEXT_TYPES = [ChannelType.GuildText, ChannelType.GuildAnnouncement];

export function isForum({ type }: Pick<ChannelState, 'type'>): boolean {
    return type === ChannelType.GuildForum || type === ChannelType.GuildMedia;
}

export function hasMessages(channel: Pick<ChannelState, 'type'>): boolean {
    return !isForum(channel) && channel.type !== ChannelType.GuildCategory;
}

export function requireTextChannel(channel: ChannelState): void {
    if (hasMessages(channel)) return;
    const code = RESTJSONErrorCodes.CannotSendMessagesInNonTextChannel;
    throw new Refusal(HttpStatus.BadRequest, code, 'Cannot send messages in a non-text channel');
}

// Discord's spec has the limits that are the same for every type of channel
export function requireChannelLimits(
    type: ChannelType,
    body: Pick<RESTPatchAPIChannelJSONBody, 'topic' | 'user_limit' | 'bitrate'>
): void {
    if (!isForum({ type }) && countCharacters(body.topic) > MAX_TOPIC) {
        throw Refusal.outsideLimit('topic', tooLong(MAX_TOPIC));
    }
    if (type !== ChannelType.GuildVoice) return;
    requireAtMost('user_limit', body.user_limit, MAX_VOICE_USERS);
    requireAtMost('bitrate', body.bitrate, MAX_BITRATE);
}

export function requireCategory(
    world: World,
    guild: GuildState,
    { type, parent_id: id }: { readonly type: ChannelType; readonly parent_id?: string | null | undefined }
): ChannelState | undefined {
    if (!id) return undefined;
    const refuse = (code: string, message: string): Refusal => Refusal.invalidField('parent_id', code, message);
    const parent = world.channels.get(id);
    if (parent?.guild_id !== guild.id) throw refuse('CHANNEL_PARENT_INVALID', 'Category does not exist');
    if (parent.type !== ChannelType.GuildCategory) throw refuse('CHANNEL_PARENT_INVALID_TYPE', 'Not a category');
    if (type === ChannelType.GuildCategory) {
        throw refuse('CHANNEL_PARENT_INVALID_PARENT', 'A category cannot be in another category');
    }
    const inside = world.channels
        .values()
        .filter(({ parent_id: parentId }) => parentId === id)
        .toArray();
    if (inside.length < MAX_IN_CATEGORY) return parent;
    const message = `Maximum number of channels in category reached (${String(MAX_IN_CATEGORY)})`;
    throw refuse('CHANNEL_PARENT_MAX_CHANNELS', message);
}

// don't call this if parent_id is the same as before because Discord then checks less
export function requirePlace(world: World, guild: GuildState, channel: Parameters<typeof requireCategory>[2]): void {
    const category = requireCategory(world, guild, channel);
    if (!category) {
        world.caller.requireInGuild(guild, 'ManageChannels');
        return;
    }
    // Discord lets a bot move a channel into a category that it can't see
    const held = withOverwrites(guild, world.caller.member(guild), category);
    if (hasAll(held, PermissionFlagsBits.ManageChannels)) return;
    throw Refusal.forbidden(world.caller.explainInChannel(category, ['ManageChannels']));
}

export function requireAtMost(field: string, value: number | null | undefined, max: number): void {
    if ((value ?? 0) > max) throw Refusal.outsideLimit(field, tooHigh(max));
}

export function requireTypeChange({ type }: ChannelState, wanted: ChannelType): void {
    if (type === wanted) return;
    const allowed = TEXT_TYPES.includes(type) ? TEXT_TYPES : [type];
    if (allowed.includes(wanted)) return;
    throw Refusal.invalidField('type', 'BASE_TYPE_CHOICES', `Value must be one of {${allowed.join(', ')}}.`);
}

// Discord ignores a tag that the forum doesn't have
export function knownTags({ available_tags: tags }: ChannelState, ids: readonly string[] | null | undefined): string[] {
    return (ids ?? []).filter((id) => tags.some((tag) => tag.id === id));
}

export function requireTag(forum: ChannelState, applied: readonly string[]): void {
    if (!hasFlag(forum, ChannelFlags.RequireTag) || applied.length > 0) return;
    throw new Refusal(
        HttpStatus.BadRequest,
        RESTJSONErrorCodes.TagRequiredToCreateAForumPostInThisChannel,
        'A tag is required to create a forum post in this channel'
    );
}

export function requireRoomForPin(world: World, post: ChannelState, flags: number | null | undefined): void {
    if (!hasFlag({ flags: flags ?? 0 }, ChannelFlags.Pinned)) return;
    const others = world.channels
        .values()
        .filter(({ id, parent_id: parent }) => parent === post.parent_id && id !== post.id);
    if (!others.some((other) => hasFlag(other, ChannelFlags.Pinned))) return;
    throw Refusal.tooMany(RESTJSONErrorCodes.MaximumNumberOfPinnedThreadsInForumHasBeenReached, 'pinned threads', 1);
}

function hasFlag({ flags }: Pick<ChannelState, 'flags'>, flag: ChannelFlags): boolean {
    return (flags & flag) !== 0;
}
