import { registerEventMiddleware } from '@seedcord/core/internal';

import type { GatewayLens } from '#handlers/GatewayLens';
import type { ValidNonInteractionKeys } from '#src/handlers/interactionTypes';
import type { EventMiddlewareOptions } from '@seedcord/core/handlers';
import type { NonEmptyTuple } from 'type-fest';

/**
 * Registers an event middleware. It runs before the handlers for every event it lists.
 *
 * @param options - The events that this middleware runs on and its ordering.
 * @decorator
 *
 * @example
 * ```ts
 * \@RegisterEventMiddleware({ events: [Events.MessageCreate], priority: 10 })
 * class Audit extends EventMiddleware<Events.MessageCreate> {
 *     async execute() {
 *         this.logger.info(this.event[0].id);
 *     }
 * }
 * ```
 *
 * @throws A **SeedcordTypeError** when `priority` is not a finite number.
 */
export function RegisterEventMiddleware<
    const Events extends NonEmptyTuple<ValidNonInteractionKeys> = NonEmptyTuple<ValidNonInteractionKeys>
>(options: EventMiddlewareOptions<Events> = {}): ReturnType<typeof registerEventMiddleware<GatewayLens, Events>> {
    return registerEventMiddleware<GatewayLens, Events>(options);
}
