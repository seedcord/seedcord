import type { PermissionInput } from '#src/discord/permissions';
import type { ChannelData } from '#src/discord/routes/channelRoutes';
import type { RoleData } from '#src/discord/routes/roleRoutes';
import type { LocaleCode } from '#src/discord/state';
import type { TestChannel } from './TestChannel';
import type { TestRole } from './TestRole';
import type { ChannelType, GuildChannelType, ThreadChannelType } from 'discord-api-types/v10';
import type { Except, ExcludeStrict } from 'type-fest';

export interface IdOption {
    /** An id that your bot has in its code or its environment. A new id by default. */
    readonly id?: string;
}

export interface GuildOptions extends IdOption {
    /** Permissions that your invite link asks for. The bot also has everything that `@everyone` can do. */
    readonly permissions?: readonly PermissionInput[];
}

export interface UserOptions extends IdOption {
    /**
     * When they made their Discord account. A year ago by default. You can't pass it together with an `id` because
     * Discord reads this date out of the id.
     */
    readonly createdAt?: Date;
    /** The language of their Discord app, like `'de'`. English by default. */
    readonly locale?: LocaleCode;
}

/**
 * Someone with the same name in another server is the same person. To add a different person with that name, pass
 * another `id`.
 */
export interface MemberOptions extends UserOptions {
    /**
     * Permissions that only this member gets, through a role of their own. That role is lower than the ones that the
     * server already has. To test who ranks higher, create the roles yourself with `guild.role()`.
     */
    readonly permissions?: readonly PermissionInput[];
    /** The roles they have. */
    readonly roles?: readonly TestRole[];
    readonly nickname?: string;
    /** Whether the member is another bot. */
    readonly bot?: boolean;
    /** When they joined the server. A month ago by default. */
    readonly joinedAt?: Date;
}

export interface JoinOptions extends Except<MemberOptions, 'joinedAt'> {
    /** The code of the invite that they use. The bot can then see that its `uses` went up. */
    readonly invite?: string;
}

export interface RoleOptions extends IdOption {
    readonly permissions?: readonly PermissionInput[];
    /** Puts the role above the bot's own, where the bot can't give it out or change it. */
    readonly aboveBot?: boolean;
    /** Discord's own fields for a role, like `{ mentionable: true }`. */
    readonly data?: RoleData;
}

export interface ChannelOptions extends IdOption {
    /** The kind of channel. A text channel by default. */
    readonly type?: ExcludeStrict<GuildChannelType, ThreadChannelType | ChannelType.GuildDirectory>;
    /** The category that the channel is in. */
    readonly parent?: TestChannel;
    /** The names of a forum's tags. */
    readonly tags?: readonly string[];
    /** Discord's own fields for a channel, like `{ topic: 'Rules', nsfw: true }`. */
    readonly data?: ChannelData;
}
