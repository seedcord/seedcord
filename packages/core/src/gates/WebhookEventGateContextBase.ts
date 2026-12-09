import { webhookActors } from '#src/receiver/webhookActors';

import type { CoreBase } from '#interfaces/CoreBase';
import type { DispatchContext } from '#src/dispatch/DispatchContext';
import type { WebhookEventName, WebhookEventPayloads } from '#src/receiver/WebhookEvents';
import type { GateContextBase } from './Gate';
import type { APIGuild, APIUser } from 'discord-api-types/v10';

/**
 * The context that a gate gets on a webhook event. Discord sends the same raw data to both transports
 * so each transport's `WebhookEventGateContext` builds on this one. Each
 * passes its own `Core`. The role and permission fields are always empty because Discord doesn't send
 * either with a webhook event.
 *
 * @typeParam TCore - The transport's `Core`.
 * @typeParam Names - One webhook event or a union of the events the gate reads. `payload` gets that event's tuple.
 */
export interface WebhookEventGateContextBase<
    TCore extends CoreBase,
    Names extends WebhookEventName
> extends GateContextBase {
    /** A gate that also runs on interactions has to check this first. Only an event context has `payload`. */
    readonly kind: 'event';
    /** A gate reads the transport's own bot and bus from it because each transport passes its `Core`. */
    readonly core: TCore;
    /** Check this name first if the gate runs on more than one webhook event because `payload` differs per event. */
    readonly eventName: Names;
    /** The same `[data, sentAt]` tuple that the handler reads from `this.event`. */
    readonly payload: WebhookEventPayloads[Names];
    /** The user in the event's data. It's null on an entitlement. Discord sends only the user's id there. */
    readonly user: APIUser | null;
    /** The guild on a guild install. It's null on every other event. */
    readonly guild: APIGuild | null;
}

export function webhookEventGate<TCore extends CoreBase, Name extends WebhookEventName>(
    core: TCore,
    eventName: Name,
    payload: WebhookEventPayloads[Name],
    dispatch: DispatchContext
): WebhookEventGateContextBase<TCore, Name> {
    // Discord doesn't send roles or permissions with a webhook event
    const actors = webhookActors(payload);
    return { kind: 'event', core, dispatch, eventName, payload, ...actors, memberRoleIds: [], memberPermissions: null };
}
