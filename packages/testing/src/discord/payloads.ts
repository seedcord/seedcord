import { ChannelType, GatewayIntentBits, GuildSystemChannelFlags } from 'discord-api-types/v10';
import { partition } from 'es-toolkit/array/partition';
import { omit } from 'es-toolkit/object/omit';
import { omitBy } from 'es-toolkit/object/omitBy';
import { pick } from 'es-toolkit/object/pick';
import { isNil } from 'es-toolkit/predicate/isNil';

import { isThread } from './permissions';

import type { StoredEmoji } from './EmojiStore';
import type { ChannelState, CommandState, GuildState, MemberState, ThreadState } from './state';
import type { World } from './World';
import type {
    APIBaseVoiceState,
    APIGuildMember,
    APIInteractionGuildMember,
    APIRole,
    APIThreadMember
} from 'discord-api-types/v10';
import type { Except } from 'type-fest';

export function rolePayload(role: APIRole): APIRole & { description: null } {
    return { ...structuredClone(role), description: null, icon: null, unicode_emoji: null };
}

// Discord only shows the creator when a bot reads an emoji over REST
export function emojiPayload(emoji: StoredEmoji): Except<StoredEmoji, 'user'> {
    return omit(emoji, ['user']);
}

export function memberPayload(member: MemberState): APIGuildMember {
    return { ...structuredClone(member), avatar: null, flags: 0, pending: false, premium_since: null };
}

// Discord doesn't repeat the user here because a message event already has it next to the member
export function memberWithoutUser(guild: GuildState | undefined, userId: string): object {
    const member = guild?.members.get(userId);
    return member ? { member: omit(memberPayload(member), ['user']) } : {};
}

export function interactionMemberPayload(member: MemberState, permissions: bigint): APIInteractionGuildMember {
    return { ...memberPayload(member), permissions: String(permissions) };
}

export function channelPayload(channel: ChannelState): object {
    const { id, type, last_message_id: lastMessageId, recipient, thread, flags } = channel;
    if (recipient) return { id, type, last_message_id: lastMessageId, recipients: [recipient], flags };
    if (thread) return threadPayload(channel, thread);
    return {
        id,
        type,
        guild_id: channel.guild_id,
        name: channel.name,
        position: channel.position,
        parent_id: channel.parent_id,
        permission_overwrites: structuredClone(channel.permission_overwrites),
        flags,
        ...fieldsOfType(channel)
    };
}

function fieldsOfType(channel: ChannelState): object {
    if (channel.type === ChannelType.GuildCategory) return {};
    const shared = {
        nsfw: channel.nsfw,
        rate_limit_per_user: channel.rate_limit_per_user,
        last_message_id: channel.last_message_id
    };
    const { settings } = channel;
    switch (channel.type) {
        case ChannelType.GuildVoice:
        case ChannelType.GuildStageVoice: {
            return {
                ...shared,
                application_id: null,
                bitrate: channel.bitrate,
                user_limit: channel.user_limit,
                rtc_region: null,
                ...pick(settings, ['rtc_region', 'video_quality_mode'])
            };
        }
        case ChannelType.GuildForum:
        case ChannelType.GuildMedia: {
            return {
                ...shared,
                topic: channel.topic,
                available_tags: channel.available_tags,
                default_forum_layout: 0,
                default_reaction_emoji: null,
                default_sort_order: null,
                ...omit(settings, ['rtc_region', 'video_quality_mode'])
            };
        }
        default: {
            const forThreads = pick(settings, ['default_auto_archive_duration', 'default_thread_rate_limit_per_user']);
            return { ...shared, topic: channel.topic, ...forThreads };
        }
    }
}

function threadPayload(channel: ChannelState, thread: ThreadState): object {
    return {
        id: channel.id,
        type: channel.type,
        guild_id: channel.guild_id,
        name: channel.name,
        parent_id: channel.parent_id,
        owner_id: thread.owner_id,
        last_message_id: channel.last_message_id,
        rate_limit_per_user: channel.rate_limit_per_user,
        thread_metadata: { ...thread.metadata },
        member_count: thread.members.size,
        message_count: thread.messageCount,
        total_message_sent: thread.totalSent,
        // Discord sends these three for a text thread too
        bitrate: channel.bitrate,
        user_limit: channel.user_limit,
        rtc_region: null,
        ...(thread.appliedTags.length > 0 && { applied_tags: thread.appliedTags }),
        flags: channel.flags
    };
}

export function voiceStatePayload(guild: GuildState, member: MemberState): APIBaseVoiceState {
    const { user, mute, deaf } = member;
    return {
        channel_id: guild.voice.get(user.id) ?? null,
        user_id: user.id,
        member: memberPayload(member),
        session_id: `voice-${user.id}`,
        mute,
        deaf,
        self_mute: false,
        self_deaf: false,
        self_video: false,
        suppress: false,
        request_to_speak_timestamp: null
    };
}

export function threadMemberPayload(threadId: string, userId: string, joinedAt: string): APIThreadMember {
    return { id: threadId, user_id: userId, join_timestamp: joinedAt, flags: 1 };
}

// Discord only adds this to a thread that the bot has joined
export function joinedThread({ id, thread }: ChannelState, botId: string): object {
    const joinedAt = thread?.members.get(botId);
    return joinedAt === undefined ? {} : { member: threadMemberPayload(id, botId, joinedAt) };
}

export function guildPayload(world: World, guild: GuildState): object {
    return {
        id: guild.id,
        name: guild.name,
        icon: null,
        splash: null,
        discovery_splash: null,
        owner_id: guild.ownerId,
        afk_channel_id: null,
        afk_timeout: 5 * 60,
        verification_level: 0,
        default_message_notifications: 0,
        explicit_content_filter: 0,
        roles: guild.roles.values().map(rolePayload).toArray(),
        emojis: world.emojis.of(guild.id).map(emojiPayload),
        stickers: [],
        features: [],
        mfa_level: 0,
        application_id: null,
        system_channel_id: guild.systemChannelId,
        system_channel_flags: GuildSystemChannelFlags.SuppressJoinNotifications,
        rules_channel_id: null,
        vanity_url_code: null,
        description: null,
        banner: null,
        premium_tier: 0,
        premium_subscription_count: 0,
        preferred_locale: guild.locale,
        public_updates_channel_id: null,
        nsfw_level: 0,
        premium_progress_bar_enabled: false,
        safety_alerts_channel_id: null,
        // null puts a setting back to the default above
        ...omitBy(guild.settings, isNil)
    };
}

// for a request with with_counts
export function guildCounts({ members }: GuildState): object {
    return {
        approximate_member_count: members.size,
        approximate_presence_count: 1 // only the bot is online
    };
}

export function guildCreatePayload(world: World, guild: GuildState): object {
    // without the presence intent, Discord only lists the bot and the people in voice
    const listsEveryone = world.intents.has(GatewayIntentBits.GuildPresences);
    const members = guild.members
        .values()
        .filter(({ user: { id } }) => listsEveryone || id === world.bot.id || guild.voice.has(id));
    const [threads, channels] = partition(world.channelsOf(guild), isThread);
    // the bot can load an archived thread later
    const active = threads.filter(
        (channel) => channel.thread?.metadata.archived !== true && world.canSee(channel, world.bot.id)
    );
    return {
        ...guildPayload(world, guild),
        joined_at: new Date().toISOString(),
        large: false,
        // discord.js ignores the guild unless this is false
        unavailable: false,
        member_count: guild.members.size,
        voice_states: guild.voice
            .keys()
            .map((id) => voiceStatePayload(guild, world.member(guild, id)))
            .toArray(),
        members: members.map(memberPayload).toArray(),
        channels: channels.map((channel) => world.gatewayChannels.show(channel)),
        threads: active.map((channel) => world.show(channel)),
        presences: [],
        stage_instances: [],
        guild_scheduled_events: [],
        soundboard_sounds: []
    };
}

export function commandPayload(
    { body, id, guild_id: guildId, version }: CommandState,
    applicationId: string,
    localizations = true
): object {
    return {
        default_member_permissions: null,
        nsfw: false,
        description: '',
        ...describedPayload(body, localizations),
        id,
        application_id: applicationId,
        version,
        ...(guildId !== undefined && { guild_id: guildId })
    };
}

interface Described {
    readonly name: string;
    readonly name_localizations?: object | null | undefined;
    readonly description_localizations?: object | null | undefined;
    readonly options?: readonly Described[] | undefined;
    readonly choices?: readonly object[] | null | undefined;
}

function describedPayload(described: Described, localizations: boolean): object {
    const { options, choices, name_localizations: names, description_localizations: descriptions, ...rest } = described;
    return {
        ...rest,
        ...(localizations && {
            name_localizations: names ?? null,
            description_localizations: descriptions ?? null
        }),
        ...(choices && { choices }),
        ...(options && { options: options.map((option) => describedPayload(option, localizations)) })
    };
}
