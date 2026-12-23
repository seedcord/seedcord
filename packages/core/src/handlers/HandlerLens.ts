import type { AppPermissionsContext, GateContextBase } from '#gates/Gate';
import type { OptionLens } from '#inputs/OptionLens';
import type { CoreBase } from '#interfaces/CoreBase';
import type { BaseReplySender } from '#reply/BaseReplySender';
import type { InteractionKind, MiddlewareKind } from '#src/metadataKeys';
import type { ChannelType, InteractionType } from 'discord-api-types/v10';
import type { KeyAsString } from 'type-fest';

/**
 * The types one transport fills in for the handler classes. A core handler class reads every transport type
 * through its lens, so one class runs on gateway, on http, and with {@link SharedLens}.
 *
 * A member typed with `this['cache']` re-reads it when a handler narrows the cache. That is how a
 * gateway handler gives each `match` case the cache its own command declares.
 */
export interface HandlerLens {
    /** The discord.js cache state. Only the gateway lens reads it. */
    readonly cache: unknown;
    readonly core: CoreBase;
    /** The sent message, which a later `edit` or `delete` takes to target it. */
    readonly message: { id: string };
    /** The transport's own file forms, beyond the portable `ReplyFile`. */
    readonly native: unknown;
    readonly sender: BaseReplySender<this['message'], this['native']>;
    /** `respond` takes an array of these, one per autocomplete suggestion. */
    readonly choice: { name: string; value: string | number };
    readonly user: unknown;
    readonly options: OptionLens;
    readonly interactions: Readonly<Record<InteractionKind, unknown>>;
    /** `@RegisterEvent` only accepts the names in this map. */
    readonly events: Readonly<Record<string, readonly unknown[]>>;
    // @Gated narrows interaction to the handler's own interaction type
    readonly interactionGate: GateContextBase & { readonly interaction: unknown };
    // @Gated narrows eventName and payload to the handler's own events
    readonly eventGate: GateContextBase & { readonly eventName: string; readonly payload: readonly unknown[] };
    /** A paginator source's loader reads the guild and the user off this. */
    readonly pageContext: { readonly interaction: unknown; readonly user: unknown; readonly core: CoreBase };
    readonly fields: unknown;
    readonly selected: { users: unknown; members: unknown; roles: unknown; channels: unknown };
    readonly targets: { user: unknown; member: unknown; message: unknown };
}

/** @internal */
export type EventName<Lens extends HandlerLens> = KeyAsString<Lens['events']>;

type BaseOf<Lens extends HandlerLens> = Lens extends { readonly base: infer Base extends HandlerLens } ? Base : Lens;

// each this['cache'] member reads the Cache generic that a transport subclass passes through here
export type WithCache<Lens extends HandlerLens, Cache> = BaseOf<Lens> & {
    readonly cache: Cache;
    readonly base: BaseOf<Lens>;
};

interface SharedUser {
    readonly id: string;
    readonly username: string;
    readonly avatar: string | null;
    readonly bot?: boolean;
}

interface SharedRole {
    readonly id: string;
    readonly name: string;
    readonly position: number;
    readonly hoist: boolean;
    readonly managed: boolean;
    readonly mentionable: boolean;
}

// SlashOptions narrows a channel option to its addChannelTypes by picking out these members
type SharedChannel = { [Type in ChannelType]: { readonly id: string; readonly type: Type } }[ChannelType];

interface SharedAttachment {
    readonly id: string;
    readonly url: string;
    readonly size: number;
}

// showModal refuses a modal handler at compile time by comparing this `type` field
interface SharedInteraction<Type extends InteractionType> {
    readonly id: string;
    readonly token: string;
    readonly type: Type;
}

interface SharedInteractions {
    readonly [InteractionKind.Slash]: SharedInteraction<InteractionType.ApplicationCommand>;
    readonly [InteractionKind.UserContextMenu]: SharedInteraction<InteractionType.ApplicationCommand>;
    readonly [InteractionKind.MessageContextMenu]: SharedInteraction<InteractionType.ApplicationCommand>;
    readonly [InteractionKind.Autocomplete]: SharedInteraction<InteractionType.ApplicationCommandAutocomplete>;
    readonly [InteractionKind.Modal]: SharedInteraction<InteractionType.ModalSubmit>;
    readonly [InteractionKind.Button]: SharedInteraction<InteractionType.MessageComponent>;
    readonly [InteractionKind.StringMenu]: SharedInteraction<InteractionType.MessageComponent>;
    readonly [InteractionKind.UserMenu]: SharedInteraction<InteractionType.MessageComponent>;
    readonly [InteractionKind.RoleMenu]: SharedInteraction<InteractionType.MessageComponent>;
    readonly [InteractionKind.ChannelMenu]: SharedInteraction<InteractionType.MessageComponent>;
    readonly [InteractionKind.MentionableMenu]: SharedInteraction<InteractionType.MessageComponent>;
    readonly [InteractionKind.MenuActionItem]: SharedInteraction<InteractionType.MessageComponent>;
}

interface SharedFields {
    getTextInputValue(customId: string): string;
}

/**
 * The lens that a handler class from `@seedcord/core/handlers` reads through. One class runs on both
 * transports because each type keeps only the fields that a discord.js structure and its raw API payload
 * share.
 */
export interface SharedLens extends HandlerLens {
    readonly cache: unknown;
    readonly core: CoreBase;
    readonly message: { id: string };
    readonly native: never;
    readonly sender: BaseReplySender<{ id: string }>;
    readonly choice: { name: string; value: string | number };
    readonly user: SharedUser;
    readonly options: {
        user: SharedUser;
        member: object;
        channel: SharedChannel;
        role: SharedRole;
        mentionable: SharedUser | SharedRole | object;
        attachment: SharedAttachment;
    };
    readonly interactions: SharedInteractions;
    // empty because only gateway receives events
    readonly events: Record<never, never>;
    // discord sends the bot's channel permissions with every interaction, on both transports
    readonly interactionGate: AppPermissionsContext & { readonly interaction: unknown };
    readonly eventGate: never;
    readonly pageContext: {
        readonly interaction: SharedInteractions[MiddlewareKind];
        readonly user: SharedUser;
        readonly core: CoreBase;
    };
    readonly fields: SharedFields;
    readonly selected: {
        users: ReadonlyMap<string, SharedUser>;
        members: ReadonlyMap<string, object>;
        roles: ReadonlyMap<string, SharedRole>;
        channels: ReadonlyMap<string, SharedChannel>;
    };
    readonly targets: { user: SharedUser; member: object | null; message: { readonly id: string } };
}
