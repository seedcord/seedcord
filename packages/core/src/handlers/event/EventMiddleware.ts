import { BaseHandler } from '#src/handlers/BaseHandler';

import type { DispatchContext } from '#src/dispatch/DispatchContext';
import type { EventDispatchResult } from '#src/dispatch/dispatchResult';
import type { EventName, HandlerLens, SharedLens } from '#src/handlers/HandlerLens';
import type { SingleEventPayload } from './EventHandler';
import type { Promisable } from 'type-fest';

/**
 * The class that each transport's `EventMiddleware` extends. {@link SharedLens} has an empty event map
 * because only gateway receives events. Extend your transport's own `EventMiddleware`.
 *
 * Middleware runs before event handlers and can stop the event by throwing a `Silence`. It doesn't take a
 * `match` because it runs the same for every event it is registered for. Specify a single event in the
 * generic and `{ events }` to read `this.event` fully typed. If you span several events (or omit `{ events }` for
 * a catchall), `this.event` narrows to `never`. Read `this.route` there, for work that doesn't depend on the
 * payload shape. Write one class per event for a middleware that needs each event's payload.
 *
 * @typeParam Names - One or more event names from the transport's event map.
 * @typeParam Lens - The transport types this middleware reads through. Each transport's class sets its own.
 */
export abstract class EventMiddleware<
    in out Names extends EventName<Lens>,
    Lens extends HandlerLens = SharedLens
> extends BaseHandler<Lens['events'][Names], Lens['core']> {
    constructor(event: Lens['events'][Names], core: Lens['core'], dispatch: DispatchContext) {
        super(event, core, dispatch, 'events');
    }

    // never on a multi-event middleware, where reading it is a compile error
    declare protected readonly event: SingleEventPayload<Names, Lens>;

    /**
     * The event that this dispatch runs for. On a catchall or multi-event middleware `this.event` is `never`.
     * Read this there for work that doesn't depend on the payload.
     */
    declare protected readonly route: Names;

    /**
     * Runs once the event finishes, newest middleware first. Every middleware whose `execute()`
     * started gets the call, a stopped chain and a throw included. Implement it to release something
     * this middleware took in `execute()`. Seedcord logs a throw in here and doesn't rethrow it.
     *
     * @param result - `outcome` reports the chain alone. `handlers` holds one entry per handler that
     * ran, empty exactly when the chain stopped the event.
     *
     * @example
     * ```ts
     * // the base declares it. an implementation carries `override`.
     * override async after(result: EventDispatchResult) {
     *     this.span.end();
     * }
     * ```
     */
    public after?(result: EventDispatchResult): Promisable<void>;
}
