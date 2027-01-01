import type { CommandBody } from './schemas/command';
import type {
    APIAttachment,
    APIGuildForumTag,
    APIMessage,
    APIOverwrite,
    APIRole,
    APIThreadMetadata,
    APIUser,
    APIWebhook,
    ChannelType,
    Locale,
    RESTPatchAPIChannelJSONBody,
    RESTPatchAPIGuildJSONBody
} from 'discord-api-types/v10';

export type LocaleCode = `${Locale}`;

export interface MemberState {
    readonly user: APIUser;
    nick: string | null;
    roles: string[];
    readonly joined_at: string;
    communication_disabled_until: string | null;
    mute: boolean;
    deaf: boolean;
}

export interface BanState {
    readonly user: APIUser;
    readonly reason: string | null;
}

// the fake only stores these and returns them
type GuildSettings = Pick<
    RESTPatchAPIGuildJSONBody,
    | 'afk_channel_id'
    | 'afk_timeout'
    | 'default_message_notifications'
    | 'description'
    | 'explicit_content_filter'
    | 'premium_progress_bar_enabled'
    | 'public_updates_channel_id'
    | 'rules_channel_id'
    | 'safety_alerts_channel_id'
    | 'system_channel_flags'
    | 'verification_level'
>;

export interface GuildState {
    readonly id: string;
    name: string;
    locale: LocaleCode;
    settings: GuildSettings;
    readonly ownerId: string;
    readonly roles: Map<string, APIRole>;
    readonly members: Map<string, MemberState>;
    readonly bans: Map<string, BanState>;
    // role ids by member id. a test's grant() and revoke() change these roles
    readonly personalRoles: Map<string, string>;
    // channel ids by user id
    readonly voice: Map<string, string>;
    systemChannelId: string | null;
}

export interface InviteState {
    readonly id: string;
    readonly code: string;
    readonly channelId: string;
    readonly guildId: string;
    readonly inviter: APIUser;
    readonly createdAt: string;
    readonly expiresAt: string | null;
    readonly maxAge: number;
    // 0 means unlimited
    readonly maxUses: number;
    uses: number;
    readonly temporary: boolean;
}

// each type of channel only has some of these
export type ChannelSettings = Pick<
    RESTPatchAPIChannelJSONBody,
    | 'default_auto_archive_duration'
    | 'default_forum_layout'
    | 'default_reaction_emoji'
    | 'default_sort_order'
    | 'default_thread_rate_limit_per_user'
    | 'rtc_region'
    | 'video_quality_mode'
>;

export interface ChannelState {
    readonly id: string;
    type: ChannelType;
    flags: number;
    // undefined in a DM
    readonly guild_id: string | undefined;
    name: string;
    position: number;
    permission_overwrites: APIOverwrite[];
    topic: string | null;
    nsfw: boolean;
    parent_id: string | null;
    rate_limit_per_user: number;
    last_message_id: string | null;
    bitrate: number;
    user_limit: number;
    // only a forum has these
    available_tags: APIGuildForumTag[];
    settings: ChannelSettings;
    readonly thread?: ThreadState;
    // undefined in a server
    readonly recipient?: APIUser;
}

export interface ThreadState {
    readonly owner_id: string;
    readonly metadata: APIThreadMetadata;
    // join times by user id
    readonly members: Map<string, string>;
    appliedTags: string[];
    messageCount: number;
    // deleting a message doesn't lower this one
    totalSent: number;
}

export interface MessageState {
    // Messages.view() adds the parts that depend on other messages and threads
    readonly data: APIMessage;
    // every uploaded file. Discord doesn't list one in data.attachments when an embed or a component shows it
    files: readonly APIAttachment[];
    // the one user who can see an ephemeral message
    readonly visibleTo: string | undefined;
    // user ids by emoji
    readonly reactions: Map<string, Set<string>>;
    // a count because two edits can have the same edited_timestamp on the kit's clock
    edits: number;
    pinnedAt?: string | undefined;
}

export interface CommandState {
    readonly id: string;
    // undefined for a global command
    readonly guild_id: string | undefined;
    readonly version: string;
    readonly body: CommandBody;
}

export type WebhookState = APIWebhook & { readonly token: string; readonly channel_id: string };
