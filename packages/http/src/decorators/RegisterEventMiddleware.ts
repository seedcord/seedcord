import { registerEventMiddleware } from '@seedcord/core/internal';

import type { HttpLens } from '#handlers/HttpLens';
import type { WebhookEventName } from '@seedcord/core';
import type { EventMiddlewareOptions } from '@seedcord/core/handlers';
import type { NonEmptyTuple } from 'type-fest';

/**
 * Registers a webhook event middleware. It runs before the handlers for every event it lists.
 *
 * @param options - The events that this middleware runs on and its ordering.
 * @decorator
 *
 * @example
 * ```ts
 * \@RegisterEventMiddleware({ events: [WebhookEvents.ApplicationAuthorized] })
 * class Audit extends EventMiddleware<typeof WebhookEvents.ApplicationAuthorized> {
 *     async execute() {
 *         this.logger.info(this.event[0].user.id);
 *     }
 * }
 * ```
 *
 * @throws A **SeedcordTypeError** when `priority` is not a finite number.
 */
export function RegisterEventMiddleware<
    const Events extends NonEmptyTuple<WebhookEventName> = NonEmptyTuple<WebhookEventName>
>(options: EventMiddlewareOptions<Events> = {}): ReturnType<typeof registerEventMiddleware<HttpLens, Events>> {
    return registerEventMiddleware<HttpLens, Events>(options);
}
