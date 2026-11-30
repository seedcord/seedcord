import {
    ChannelMenuHandler as CoreChannelMenuHandler,
    MentionableMenuHandler as CoreMentionableMenuHandler,
    RoleMenuHandler as CoreRoleMenuHandler,
    StringMenuHandler as CoreStringMenuHandler,
    UserMenuHandler as CoreUserMenuHandler
} from '@seedcord/core/handlers';
import { HandlerTransport } from '@seedcord/core/internal';

import type { GatewayLens } from '#handlers/GatewayLens';
import type { WithCache } from '@seedcord/core/internal';
import type { AnyCustomId } from '@seedcord/custom-id';
import type { CacheType } from 'discord.js';

/**
 * Base class for a string select menu handler.
 *
 * Register the customId definitions with `@StringMenuRoute`, list the same ones in the generic, then read
 * the chosen option values from `this.values`. Read `this.params` for a single route or `this.match` for
 * several. Reply through the handler members, or rewrite the source message with `this.update`.
 *
 * @typeParam Defs - The customId definitions this handler decodes, e.g. `[typeof TopicsId]`.
 * @typeParam Cache - The interaction cache state, `'cached'` by default.
 *
 * @example
 * ```ts
 * \@StringMenuRoute(TopicsId)
 * class Topics extends StringMenuHandler<[typeof TopicsId]> {
 *     async execute() {
 *         const { userId } = this.params;
 *         await this.update(`<@${userId}> now follows ${this.values.join(', ')}`);
 *     }
 * }
 * ```
 */
export abstract class StringMenuHandler<
    Defs extends readonly AnyCustomId[],
    Cache extends CacheType = 'cached'
> extends CoreStringMenuHandler<Defs, WithCache<GatewayLens, Cache>> {
    /** @internal */
    public static override readonly [HandlerTransport] = 'gateway';
}

/**
 * Base class for a user select menu handler.
 *
 * Beside `this.values` this handler declares `this.users` and `this.members`. Register the customId
 * definitions with `@UserMenuRoute` and list the same ones in the generic.
 *
 * @typeParam Defs - The customId definitions this handler decodes, e.g. `[typeof AssignId]`.
 * @typeParam Cache - The interaction cache state, `'cached'` by default.
 *
 * @example
 * ```ts
 * \@UserMenuRoute(AssignId)
 * class Assign extends UserMenuHandler<[typeof AssignId]> {
 *     async execute() {
 *         const { roleId } = this.params;
 *         await this.reply(`assigning ${this.users.size} member(s) to <@&${roleId}>`);
 *     }
 * }
 * ```
 */
export abstract class UserMenuHandler<
    Defs extends readonly AnyCustomId[],
    Cache extends CacheType = 'cached'
> extends CoreUserMenuHandler<Defs, WithCache<GatewayLens, Cache>> {
    /** @internal */
    public static override readonly [HandlerTransport] = 'gateway';
}

/**
 * Base class for a role select menu handler.
 *
 * Beside `this.values` this handler declares `this.roles`. Register the customId definitions with
 * `@RoleMenuRoute` and list the same ones in the generic.
 *
 * @typeParam Defs - The customId definitions this handler decodes, e.g. `[typeof GrantId]`.
 * @typeParam Cache - The interaction cache state, `'cached'` by default.
 *
 * @example
 * ```ts
 * \@RoleMenuRoute(GrantId)
 * class Grant extends RoleMenuHandler<[typeof GrantId]> {
 *     async execute() {
 *         await this.update(`granting ${this.roles.size} role(s)`);
 *     }
 * }
 * ```
 */
export abstract class RoleMenuHandler<
    Defs extends readonly AnyCustomId[],
    Cache extends CacheType = 'cached'
> extends CoreRoleMenuHandler<Defs, WithCache<GatewayLens, Cache>> {
    /** @internal */
    public static override readonly [HandlerTransport] = 'gateway';
}

/**
 * Base class for a channel select menu handler.
 *
 * Beside `this.values` this handler declares `this.channels`. Register the customId definitions with
 * `@ChannelMenuRoute` and list the same ones in the generic.
 *
 * @typeParam Defs - The customId definitions this handler decodes, e.g. `[typeof LogTargetId]`.
 * @typeParam Cache - The interaction cache state, `'cached'` by default.
 *
 * @example
 * ```ts
 * \@ChannelMenuRoute(LogTargetId)
 * class LogTarget extends ChannelMenuHandler<[typeof LogTargetId]> {
 *     async execute() {
 *         await this.update(`logging to ${this.channels.size} channel(s)`);
 *     }
 * }
 * ```
 */
export abstract class ChannelMenuHandler<
    Defs extends readonly AnyCustomId[],
    Cache extends CacheType = 'cached'
> extends CoreChannelMenuHandler<Defs, WithCache<GatewayLens, Cache>> {
    /** @internal */
    public static override readonly [HandlerTransport] = 'gateway';
}

/**
 * Base class for a mentionable select menu handler.
 *
 * A mentionable menu accepts users and roles together. `this.users`, `this.members`, and `this.roles`
 * can each come back empty.
 *
 * @typeParam Defs - The customId definitions this handler decodes, e.g. `[typeof InviteId]`.
 * @typeParam Cache - The interaction cache state, `'cached'` by default.
 *
 * @example
 * ```ts
 * \@MentionableMenuRoute(InviteId)
 * class Invite extends MentionableMenuHandler<[typeof InviteId]> {
 *     async execute() {
 *         await this.update(`inviting ${this.users.size} user(s) and ${this.roles.size} role(s)`);
 *     }
 * }
 * ```
 */
export abstract class MentionableMenuHandler<
    Defs extends readonly AnyCustomId[],
    Cache extends CacheType = 'cached'
> extends CoreMentionableMenuHandler<Defs, WithCache<GatewayLens, Cache>> {
    /** @internal */
    public static override readonly [HandlerTransport] = 'gateway';
}
