import { registerEvent } from '@seedcord/core/internal';

import type { HttpLens } from '#handlers/HttpLens';
import type { WebhookEventName } from '@seedcord/core';
import type { EventSpec } from '@seedcord/core/handlers';

/**
 * Runs the decorated handler on each webhook event that a tuple lists. Each tuple can set its own options.
 *
 * @typeParam Defs - The event tuples, each with a name from {@link WebhookEvents}.
 * @param defs - One or more tuples of `[event, options]`.
 * @decorator
 * @example
 * ```ts
 * \@RegisterEvent([WebhookEvents.EntitlementCreate], [WebhookEvents.EntitlementUpdate])
 * class Purchases extends EventHandler<typeof WebhookEvents.EntitlementCreate | typeof WebhookEvents.EntitlementUpdate> {
 *     async execute() {
 *         await this.match({
 *             [WebhookEvents.EntitlementCreate]: (entitlement) => this.grant(entitlement),
 *             [WebhookEvents.EntitlementUpdate]: (entitlement) => this.grant(entitlement)
 *         });
 *     }
 * }
 * ```
 */
export function RegisterEvent<const Defs extends readonly EventSpec<WebhookEventName>[]>(
    ...defs: Defs
): ReturnType<typeof registerEvent<HttpLens, Defs>> {
    return registerEvent<HttpLens, Defs>(defs);
}
