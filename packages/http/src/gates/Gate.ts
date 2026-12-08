import type { Core } from '#interfaces/Core';
import type { Repliables } from '#src/handlers/interactionTypes';
import type { AppPermissionsContext, GateContextBase, WebhookEventName, WebhookEventPayloads } from '@seedcord/core';
import type { APIGuild, APIInteractionGuildMember, APIUser } from 'discord-api-types/v10';

/**
 * The interaction gate context on the HTTP transport. It extends the scalar {@link AppPermissionsContext} with the
 * raw interaction payload and the user and member in the payload. A gate reading button fields, inferred
 * from its `ctx` annotation, is rejected on a slash handler.
 *
 * `memberGuildPermissions` and `appGuildPermissions` are absent because the http transport doesn't
 * deliver role-derived permission sets. A gate requiring `GuildPermissionsContext` (a permission gate with
 * `in: 'guild'`) is a compile error on an http handler.
 *
 * @typeParam Repliable - The interaction type the gate reads, narrowing which handlers accept it.
 *
 * @example
 * ```ts
 * import type { APIMessageComponentButtonInteraction } from 'discord-api-types/v10';
 *
 * // a button-only gate: the Repliable generic narrows which handlers accept it
 * const ButtonGate = defineGate('btn', (ctx: InteractionGateContext<APIMessageComponentButtonInteraction>) => {
 *     void ctx.interaction; // APIMessageComponentButtonInteraction
 * });
 * ```
 */
export interface InteractionGateContext<Repliable extends Repliables = Repliables> extends AppPermissionsContext {
    /** Narrow on this before reading `interaction`. */
    readonly kind: 'interaction';
    readonly core: Core;
    /** The raw interaction payload, which is the reply target. */
    readonly interaction: Repliable;
    /** Every repliable interaction contains a user. */
    readonly user: APIUser;
    /** The invoking member, or null in a DM. */
    readonly member: APIInteractionGuildMember | null;
}

/**
 * The gate context for a webhook event on the HTTP transport. A permission gate is a compile error on
 * an http event handler because Discord sends a webhook event without any permissions. The user and
 * guild are the raw objects from the event's data.
 *
 * @typeParam Names - The webhook events the gate reads, narrowing which handlers accept it.
 *
 * @example
 * ```ts
 * // runs the handler only for a guild install
 * const GuildInstallsOnly = defineGate('guild-install', (ctx: EventGateContext<'applicationAuthorized'>) => {
 *     if (!ctx.guild) throw new Silence();
 * });
 * ```
 */
export interface EventGateContext<Names extends WebhookEventName = WebhookEventName> extends GateContextBase {
    /** A gate that also runs on interactions has to check this first. Only an event context has `payload`. */
    readonly kind: 'event';
    readonly core: Core;
    readonly eventName: Names;
    /** `[data, sentAt]`, as the handler gets it in `this.event`. */
    readonly payload: WebhookEventPayloads[Names];
    /** The user in the event's data. It's null on an entitlement. Discord sends only the user's id there. */
    readonly user: APIUser | null;
    /** The guild on a guild install. It's null on every other event. */
    readonly guild: APIGuild | null;
}
