import type { HandlerOutcome } from '#src/dispatch/dispatchResult';
import type { EventName, HandlerLens } from '#src/handlers/HandlerLens';
import type { DispatchOutcome } from './Subscriptions';

/** What `unhandledEventError` publishes when an event's dispatch throws past the fault boundary. */
export interface UnhandledEventErrorData<Lens extends HandlerLens> {
    error: Error;
    name: EventName<Lens>;
}

/** What `eventDispatching` publishes before an event's handlers run, with the args typed by event name. */
export type EventDispatchingData<Lens extends HandlerLens> = {
    [Name in EventName<Lens>]: { dispatchId: string; name: Name; args: Lens['events'][Name] };
}[EventName<Lens>];

/** What `eventDispatched` publishes once an event's handlers settle. */
export interface EventDispatchedData<Lens extends HandlerLens> {
    /** The id from `eventDispatching`. A listener pairs the two events by it. */
    dispatchId: string;
    name: EventName<Lens>;
    /** How the middleware chain ended. If the chain refused the event, `handlers` is empty. */
    outcome: DispatchOutcome;
    /** One entry per handler that ran, in the order they ran. */
    handlers: readonly HandlerOutcome[];
    /**
     * From when the dispatch's steps start until every handler and its phase hooks finish. The outer
     * `aroundDispatch` hook's own code doesn't count. A clock change never affects it.
     */
    durationMs: number;
}
