import type { Core } from '#interfaces/Core';
import type { GatewayWebhookEventName, Repliables, ValidNonInteractionKeys } from '#src/handlers/interactionTypes';
import type { AppPermissionsContext, GuildPermissionsContext } from '@seedcord/core';
import type { WebhookEventGate } from '@seedcord/core/internal';
import type { ClientEvents, Guild, GuildMember, User } from 'discord.js';

/**
 * The context that a gate gets on an interaction. It extends {@link GuildPermissionsContext} with the live interaction and
 * the djs objects resolved from the gateway cache. TypeScript reads `Repliable` from the `ctx`
 * annotation. It rejects a gate on a slash handler when the gate reads button-specific fields.
 * `user` is always present because `interaction` is the reply target. Use
 * {@link NonModalInteraction} to exclude ModalSubmit when the gate needs a reliable caller member or
 * channel.
 *
 * @typeParam Repliable - The interaction type the gate reads, narrowing which handlers accept it.
 *
 * @example
 * ```ts
 * import type { ButtonInteraction } from 'discord.js';
 *
 * // a button-only gate: the Repliable generic narrows which handlers accept it
 * const ButtonGate = defineGate('btn', (ctx: InteractionGateContext<ButtonInteraction>) => {
 *     void ctx.interaction; // ButtonInteraction
 * });
 * ```
 */
export interface InteractionGateContext<Repliable extends Repliables = Repliables>
    extends GuildPermissionsContext, AppPermissionsContext {
    /** The literal `'interaction'`. Narrow on it before reading `interaction`. */
    readonly kind: 'interaction';
    /** The running framework, with the gateway's bot and bus. */
    readonly core: Core;
    /** The interaction being handled, which is the reply target. */
    readonly interaction: Repliable;
    /** The invoking user, always present on an interaction. */
    readonly user: User;
    /** The guild that the interaction happened in, or null in a DM. */
    readonly guild: Guild | null;
    /** The invoking member from the cache, or null outside a guild or when uncached. */
    readonly member: GuildMember | null;
}

/**
 * The context that a gate gets on an event. It extends {@link GuildPermissionsContext} with the event payload and the djs
 * objects derived from it. TypeScript reads `Names` from the `ctx` annotation. It rejects a gate on a
 * handler for a different event when the gate reads one event's `payload`. The default supports
 * every discord.js event.
 *
 * @typeParam Names - One event or a union of the events the gate reads. `payload` gets that event's args tuple.
 *
 * @example
 * ```ts
 * import { Events } from 'discord.js';
 *
 * // gate keyed to one event, so payload is typed to that event's args tuple
 * const OnMessage = defineGate('msg', (ctx: EventGateContext<Events.MessageCreate>) => {
 *     void ctx.payload; // [Message]
 * });
 * ```
 */
export interface EventGateContext<
    Names extends ValidNonInteractionKeys = ValidNonInteractionKeys
> extends GuildPermissionsContext {
    /** The literal `'event'`, narrow on it before reading `payload`. */
    readonly kind: 'event';
    /** The running framework, with the gateway's bot and bus. */
    readonly core: Core;
    /** The event being handled. */
    readonly eventName: Names;
    /** The event's arguments, typed to that event's args tuple. */
    readonly payload: ClientEvents[Names];
    /** The acting user derived from the payload, or null when the event doesn't have one. */
    readonly user: User | null;
    /** The guild derived from the payload, or null. */
    readonly guild: Guild | null;
    /** The acting member derived from the payload, or null. */
    readonly member: GuildMember | null;
}

/**
 * A gate's context on `applicationAuthorized` and `applicationDeauthorized`, the two webhook events
 * that a gateway bot receives. `user` and `guild` are `discord-api-types` objects because Discord
 * sends them raw. TypeScript rejects an {@link EventGateContext} gate on a webhook event handler
 * because that context reads discord.js classes.
 *
 * @typeParam Names - One or both of the webhook events that a gateway bot receives.
 *
 * @example
 * ```ts
 * // runs the handler only for a guild install
 * const GuildInstallsOnly = defineGate('guild-install', (ctx: WebhookEventGateContext<'applicationAuthorized'>) => {
 *     if (!ctx.guild) throw new Silence();
 * });
 * ```
 */
export type WebhookEventGateContext<Names extends GatewayWebhookEventName = GatewayWebhookEventName> = WebhookEventGate<
    Core,
    Names
>;

/**
 * What a gateway gate's check receives, tagged by `ctx.kind`. Narrow on `kind` before reading
 * `interaction` or `payload`.
 *
 * @see {@link InteractionGateContext}
 * @see {@link EventGateContext}
 *
 * @example
 * ```ts
 * // a gate that takes either context narrows on ctx.kind
 * const Either = defineGate('either', (ctx: GateContext) => {
 *     if (ctx.kind === 'interaction') void ctx.interaction;
 *     else void ctx.payload;
 * });
 * ```
 */
export type GateContext = InteractionGateContext | EventGateContext;
