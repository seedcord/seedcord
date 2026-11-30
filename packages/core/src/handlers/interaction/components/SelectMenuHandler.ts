import { readerFor } from '#src/handlers/InteractionReader';

import { ComponentHandler } from './ComponentHandler';

import type { ComponentKindBrand } from '#decorators/brands';
import type { HandlerLens, SharedLens } from '#src/handlers/HandlerLens';
import type { InteractionKind, MenuKind } from '#src/metadataKeys';
import type { AnyCustomId } from '@seedcord/custom-id';

/**
 * Adds `values` to every select menu handler. Extend {@link StringMenuHandler}, {@link UserMenuHandler},
 * {@link RoleMenuHandler}, {@link ChannelMenuHandler}, or {@link MentionableMenuHandler} instead of this
 * class.
 *
 * @typeParam Kind - The select menu kind
 * @typeParam Defs - The custom ID definitions this handler is registered for
 * @typeParam Lens - The transport types this handler reads through. Each transport's class sets its own.
 */
export abstract class SelectMenuHandler<
    Kind extends MenuKind,
    Defs extends readonly AnyCustomId[],
    Lens extends HandlerLens
> extends ComponentHandler<Lens['interactions'][Kind], Defs, Lens> {
    // each menu's route decorator reads this to reject a handler of another kind
    /** @internal */
    declare readonly [ComponentKindBrand]?: Kind;

    /** The values that the user picked. On every menu but the string menu they're snowflake ids. */
    protected get values(): string[] {
        return readerFor<Lens>(this.core).values(this.event);
    }
}

/**
 * Extend this in a plugin whose string select menu handler runs on both transports. A bot extends its own
 * transport's `StringMenuHandler`. Read the picked option values from `this.values`.
 *
 * @typeParam Defs - The custom ID definitions this handler decodes, e.g. `[typeof TopicsId]`.
 * @typeParam Lens - The transport types this handler reads through. A plugin gets {@link SharedLens} by default. That default lets one class run on both transports.
 */
export abstract class StringMenuHandler<
    Defs extends readonly AnyCustomId[],
    Lens extends HandlerLens = SharedLens
> extends SelectMenuHandler<InteractionKind.StringMenu, Defs, Lens> {}

/**
 * Extend this in a plugin whose user select menu handler runs on both transports. A bot extends its own
 * transport's `UserMenuHandler`. Beside `this.values` it has `this.users` and `this.members`.
 *
 * @typeParam Defs - The custom ID definitions this handler decodes, e.g. `[typeof AssignId]`.
 * @typeParam Lens - The transport types this handler reads through. A plugin gets {@link SharedLens} by default. That default lets one class run on both transports.
 */
export abstract class UserMenuHandler<
    Defs extends readonly AnyCustomId[],
    Lens extends HandlerLens = SharedLens
> extends SelectMenuHandler<InteractionKind.UserMenu, Defs, Lens> {
    /** Resolved from the ids in `this.values`, keyed by id. */
    protected get users(): Lens['selected']['users'] {
        return readerFor<Lens>(this.core).selected(this.event).users;
    }

    /** The guild members behind the picked users, keyed by id. Discord sends them only inside a guild. */
    protected get members(): Lens['selected']['members'] {
        return readerFor<Lens>(this.core).selected(this.event).members;
    }
}

/**
 * Extend this in a plugin whose role select menu handler runs on both transports. A bot extends its own
 * transport's `RoleMenuHandler`. Beside `this.values` it has `this.roles`.
 *
 * @typeParam Defs - The custom ID definitions this handler decodes, e.g. `[typeof GrantId]`.
 * @typeParam Lens - The transport types this handler reads through. A plugin gets {@link SharedLens} by default. That default lets one class run on both transports.
 */
export abstract class RoleMenuHandler<
    Defs extends readonly AnyCustomId[],
    Lens extends HandlerLens = SharedLens
> extends SelectMenuHandler<InteractionKind.RoleMenu, Defs, Lens> {
    /** Resolved from the ids in `this.values`, keyed by id. */
    protected get roles(): Lens['selected']['roles'] {
        return readerFor<Lens>(this.core).selected(this.event).roles;
    }
}

/**
 * Extend this in a plugin whose channel select menu handler runs on both transports. A bot extends its own
 * transport's `ChannelMenuHandler`. Beside `this.values` it has `this.channels`.
 *
 * @typeParam Defs - The custom ID definitions this handler decodes, e.g. `[typeof LogTargetId]`.
 * @typeParam Lens - The transport types this handler reads through. A plugin gets {@link SharedLens} by default. That default lets one class run on both transports.
 */
export abstract class ChannelMenuHandler<
    Defs extends readonly AnyCustomId[],
    Lens extends HandlerLens = SharedLens
> extends SelectMenuHandler<InteractionKind.ChannelMenu, Defs, Lens> {
    /** Resolved from the ids in `this.values`, keyed by id. */
    protected get channels(): Lens['selected']['channels'] {
        return readerFor<Lens>(this.core).selected(this.event).channels;
    }
}

/**
 * Extend this in a plugin whose mentionable select menu handler runs on both transports. A bot extends its
 * own transport's `MentionableMenuHandler`. A mentionable menu takes users and roles together, so
 * `this.users`, `this.members`, and `this.roles` can each come back empty.
 *
 * @typeParam Defs - The custom ID definitions this handler decodes, e.g. `[typeof InviteId]`.
 * @typeParam Lens - The transport types this handler reads through. A plugin gets {@link SharedLens} by default. That default lets one class run on both transports.
 */
export abstract class MentionableMenuHandler<
    Defs extends readonly AnyCustomId[],
    Lens extends HandlerLens = SharedLens
> extends SelectMenuHandler<InteractionKind.MentionableMenu, Defs, Lens> {
    /** Resolved from the ids in `this.values`, keyed by id. */
    protected get users(): Lens['selected']['users'] {
        return readerFor<Lens>(this.core).selected(this.event).users;
    }

    /** The guild members behind the picked users, keyed by id. Discord sends them only inside a guild. */
    protected get members(): Lens['selected']['members'] {
        return readerFor<Lens>(this.core).selected(this.event).members;
    }

    /** Resolved from the ids in `this.values`, keyed by id. */
    protected get roles(): Lens['selected']['roles'] {
        return readerFor<Lens>(this.core).selected(this.event).roles;
    }
}
