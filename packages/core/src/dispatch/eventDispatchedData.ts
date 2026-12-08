import type { EventName, HandlerLens } from '#src/handlers/HandlerLens';
import type { EventDispatchedData, EventDispatchingData } from '#subscribers/types/eventSubscriptionData';
import type { EventDispatchResult } from './dispatchResult';

export function eventDispatchingData<Lens extends HandlerLens, Name extends EventName<Lens>>(
    dispatchId: string,
    name: Name,
    args: Lens['events'][Name]
): EventDispatchingData<Lens> {
    return { dispatchId, name, args };
}

export function eventDispatchedData<Lens extends HandlerLens>(
    dispatchId: string,
    name: EventName<Lens>,
    result: EventDispatchResult,
    durationMs: number
): EventDispatchedData<Lens> {
    return {
        dispatchId,
        name,
        outcome: result.outcome,
        handlers: result.handlers.map(({ handler, outcome }) => ({ handler, outcome })),
        durationMs
    };
}
