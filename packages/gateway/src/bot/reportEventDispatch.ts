import { PublishDefault } from '@seedcord/core/internal';

import type { GatewayLens } from '#handlers/GatewayLens';
import type { ValidNonInteractionKeys } from '#handlers/interactionTypes';
import type { Core } from '#interfaces/Core';
import type { EventDispatchResult, SubscriptionData } from '@seedcord/core';

export function reportEventDispatching<Name extends ValidNonInteractionKeys>(
    core: Core,
    dispatchId: string,
    name: Name,
    args: GatewayLens['events'][Name]
): void {
    // justified: the generic key erases the per-event tuple and args matches name here
    core.bus[PublishDefault]('eventDispatching', { dispatchId, name, args } as SubscriptionData<'eventDispatching'>);
}

// the interaction side of this is core's reportDispatch
export function reportEventDispatched(
    core: Core,
    dispatchId: string,
    name: ValidNonInteractionKeys,
    result: EventDispatchResult,
    durationMs: number
): void {
    core.bus[PublishDefault]('eventDispatched', {
        dispatchId,
        name,
        outcome: result.outcome,
        handlers: result.handlers.map(({ handler, outcome }) => ({ handler, outcome })),
        durationMs
    });
}
