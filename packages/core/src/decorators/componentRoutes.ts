import { storeComponentRoute } from '#decorators/interactionRoutes';
import { InteractionKind } from '#src/metadataKeys';

import type { RoutableConstructor } from '#decorators/interactionRoutes';
import type { Mismatch, SameSet } from '#decorators/routes';
import type { ComponentKind } from '#src/metadataKeys';
import type { ComponentDefsBrand, ComponentKindBrand } from './brands';
import type { AnyCustomId } from '@seedcord/custom-id';

type ComponentOf<TCtor extends RoutableConstructor> =
    InstanceType<TCtor> extends {
        [ComponentKindBrand]?: infer Brand extends ComponentKind;
    }
        ? Brand
        : never;

type DefsOf<TCtor extends RoutableConstructor> =
    InstanceType<TCtor> extends {
        [ComponentDefsBrand]?: infer Defs extends readonly AnyCustomId[];
    }
        ? Defs
        : never;

type AssertComponentRoute<
    Brand extends ComponentKind,
    Defs extends readonly AnyCustomId[],
    TCtor extends RoutableConstructor
> =
    SameSet<Brand, ComponentOf<TCtor>> extends true
        ? // only one assignability direction since a bidirectional check would reject const-inferred readonly tuples
          [DefsOf<TCtor>] extends [Defs]
            ? TCtor
            : Mismatch<'the customId definitions do not match the handler generic', Defs, DefsOf<TCtor>>
        : Mismatch<'the decorator does not match the handler kind', Brand, ComponentOf<TCtor>>;

/**
 * Routes button interactions to handler classes.
 *
 * Pass the {@link CustomId} definition(s) that this handler decodes. List the same ones in the handler's
 * generic. Passing different definitions to the decorator and the generic is a compile error. The handler
 * still gets a click whose custom ID came from an older shape because routing matches the stable prefix.
 * Reading this.params there throws StaleCustomId. The controller boundary turns that error into a reply.
 *
 * @param defs - The customId definition(s) this handler decodes, one per route.
 * @decorator
 */
export function ButtonRoute<const Defs extends readonly AnyCustomId[]>(...defs: Defs) {
    return function <TCtor extends RoutableConstructor>(
        constructor: AssertComponentRoute<InteractionKind.Button, Defs, TCtor>
    ): void {
        storeComponentRoute(InteractionKind.Button, defs, constructor);
    };
}

/**
 * Routes modal submissions to handler classes.
 *
 * Pass the {@link CustomId} definition(s) that this handler decodes. List the same ones in the handler's
 * generic. Passing different definitions to the decorator and the generic is a compile error. Routing
 * matches the stable prefix of the custom ID. `this.params` throws StaleCustomId when the custom ID came from an
 * older shape.
 *
 * @param defs - The customId definition(s) this handler decodes, one per route.
 * @decorator
 */
export function ModalRoute<const Defs extends readonly AnyCustomId[]>(...defs: Defs) {
    return function <TCtor extends RoutableConstructor>(
        constructor: AssertComponentRoute<InteractionKind.Modal, Defs, TCtor>
    ): void {
        storeComponentRoute(InteractionKind.Modal, defs, constructor);
    };
}

/**
 * Routes clicks on overflow menu items to a `MenuActionItemHandler`.
 *
 * Each item with a custom ID sends its own click. Pass the {@link CustomId} definition(s) of the items that
 * this handler decodes. List the same ones in the handler's generic. Discord doesn't send a click for a
 * link item.
 *
 * @param defs - The customId definition(s) this handler decodes, one per route.
 * @decorator
 * @example
 * ```ts
 * \@MenuActionItemRoute(ArchiveId)
 * class Archive extends MenuActionItemHandler<[typeof ArchiveId]> {
 *     async execute() {
 *         await this.reply(`archived <#${this.params.threadId}>`);
 *     }
 * }
 * ```
 */
export function MenuActionItemRoute<const Defs extends readonly AnyCustomId[]>(...defs: Defs) {
    return function <TCtor extends RoutableConstructor>(
        constructor: AssertComponentRoute<InteractionKind.MenuActionItem, Defs, TCtor>
    ): void {
        storeComponentRoute(InteractionKind.MenuActionItem, defs, constructor);
    };
}

/**
 * Routes string select menu interactions to a `StringMenuHandler`.
 *
 * Pass the {@link CustomId} definition(s) that this handler decodes. List the same ones in the handler's
 * generic. Read the chosen option values from `this.values`.
 *
 * @param defs - The customId definition(s) this handler decodes, one per route.
 * @decorator
 * @example
 * ```ts
 * \@StringMenuRoute(TopicsId)
 * class Topics extends StringMenuHandler<[typeof TopicsId]> {
 *     async execute() {
 *         await this.update(`following ${this.values.join(', ')}`);
 *     }
 * }
 * ```
 */
export function StringMenuRoute<const Defs extends readonly AnyCustomId[]>(...defs: Defs) {
    return function <TCtor extends RoutableConstructor>(
        constructor: AssertComponentRoute<InteractionKind.StringMenu, Defs, TCtor>
    ): void {
        storeComponentRoute(InteractionKind.StringMenu, defs, constructor);
    };
}

/**
 * Routes user select menu interactions to a `UserMenuHandler`.
 *
 * Pass the {@link CustomId} definition(s) that this handler decodes. List the same ones in the handler's
 * generic. Along with `this.values`, the handler declares `this.users` and `this.members`. Discord resolves
 * the members only inside a guild.
 *
 * @param defs - The customId definition(s) this handler decodes, one per route.
 * @decorator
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
export function UserMenuRoute<const Defs extends readonly AnyCustomId[]>(...defs: Defs) {
    return function <TCtor extends RoutableConstructor>(
        constructor: AssertComponentRoute<InteractionKind.UserMenu, Defs, TCtor>
    ): void {
        storeComponentRoute(InteractionKind.UserMenu, defs, constructor);
    };
}

/**
 * Routes role select menu interactions to a `RoleMenuHandler`.
 *
 * Pass the {@link CustomId} definition(s) that this handler decodes. List the same ones in the handler's
 * generic. Along with `this.values`, the handler declares `this.roles`.
 *
 * @param defs - The customId definition(s) this handler decodes, one per route.
 * @decorator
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
export function RoleMenuRoute<const Defs extends readonly AnyCustomId[]>(...defs: Defs) {
    return function <TCtor extends RoutableConstructor>(
        constructor: AssertComponentRoute<InteractionKind.RoleMenu, Defs, TCtor>
    ): void {
        storeComponentRoute(InteractionKind.RoleMenu, defs, constructor);
    };
}

/**
 * Routes channel select menu interactions to a `ChannelMenuHandler`.
 *
 * Pass the {@link CustomId} definition(s) that this handler decodes. List the same ones in the handler's
 * generic. Along with `this.values`, the handler declares `this.channels`.
 *
 * @param defs - The customId definition(s) this handler decodes, one per route.
 * @decorator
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
export function ChannelMenuRoute<const Defs extends readonly AnyCustomId[]>(...defs: Defs) {
    return function <TCtor extends RoutableConstructor>(
        constructor: AssertComponentRoute<InteractionKind.ChannelMenu, Defs, TCtor>
    ): void {
        storeComponentRoute(InteractionKind.ChannelMenu, defs, constructor);
    };
}

/**
 * Routes mentionable select menu interactions to a `MentionableMenuHandler`.
 *
 * Pass the {@link CustomId} definition(s) that this handler decodes. List the same ones in the handler's
 * generic. A mentionable menu accepts users and roles together. `this.users`, `this.members`, and
 * `this.roles` can each come back empty.
 *
 * @param defs - The customId definition(s) this handler decodes, one per route.
 * @decorator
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
export function MentionableMenuRoute<const Defs extends readonly AnyCustomId[]>(...defs: Defs) {
    return function <TCtor extends RoutableConstructor>(
        constructor: AssertComponentRoute<InteractionKind.MentionableMenu, Defs, TCtor>
    ): void {
        storeComponentRoute(InteractionKind.MentionableMenu, defs, constructor);
    };
}
