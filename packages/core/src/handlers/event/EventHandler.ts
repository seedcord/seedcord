import { BaseHandler } from '#src/handlers/BaseHandler';
import { runCase } from '#src/handlers/runCase';

import type { LensBrand } from '#decorators/brands';
import type { DispatchContext } from '#src/dispatch/DispatchContext';
import type { EventName, HandlerLens, SharedLens } from '#src/handlers/HandlerLens';
import type { CaseReturn, MatchResult, OnlyCases } from '#src/handlers/runCase';
import type { IsUnion } from 'type-fest';

// never on a union because each event's payload tuple has a different shape
export type SingleEventPayload<Names extends EventName<Lens>, Lens extends HandlerLens> =
    IsUnion<Names> extends true ? never : Lens['events'][Names];

// a single tuple param would hide the discord.js labels from editor signature help
type EventMatchCases<Names extends EventName<Lens>, Lens extends HandlerLens, Ret> = {
    [Name in Names]: (...args: Lens['events'][Name]) => CaseReturn<Ret>;
};

/**
 * The class that each transport's `EventHandler` extends. {@link SharedLens} has an empty event map
 * because only gateway receives events. Extend your transport's own `EventHandler`.
 *
 * Pass the event name(s) as the generic, the same one(s) as `@RegisterEvent`. On a single-event handler, read
 * `this.event` (the payload tuple) directly. On a handler registered for several events, branch with `this.match`,
 * keyed by event name. TypeScript can't read a union of payload tuples by position.
 *
 * @typeParam Names - One or more event names from the transport's event map.
 * @typeParam Lens - The transport types this handler reads through. Each transport's class sets its own.
 */
export abstract class EventHandler<
    in out Names extends EventName<Lens>,
    Lens extends HandlerLens = SharedLens
> extends BaseHandler<Lens['events'][Names], Lens['core']> {
    // @Gated reads the handler's gate context off the lens
    /** @internal */
    declare readonly [LensBrand]?: Lens;

    constructor(event: Lens['events'][Names], core: Lens['core'], dispatch: DispatchContext) {
        super(event, core, dispatch, 'events');
    }

    // never on a multi-event handler, where reading it is a compile error
    declare protected readonly event: SingleEventPayload<Names, Lens>;

    /** The event that started this dispatch. Read it to tell the events apart on a multi-event handler. */
    declare protected readonly route: Names;

    /**
     * Run the case for the current event. Use this only when the handler is registered for several
     * events. On a single-event handler, read `this.event` directly. On a multi-event handler `this.event` is
     * `never`, so match is the only way to read the payload.
     *
     * Provide one case per registered event, keyed by its name. Each case receives that event's own payload
     * tuple. The cases must cover every event in the generic. A missing event or an unknown key is a
     * compile error.
     *
     * @param cases - One handler per registered event, keyed by event name.
     * @typeParam Ret - The type that every case must return. Leave it out to get the union of what the cases return.
     * @returns The result of the case that ran.
     *
     * @example
     * ```ts
     * \@RegisterEvent([Events.MessageCreate], [Events.MessageUpdate])
     * class MessageWatcher extends EventHandler<Events.MessageCreate | Events.MessageUpdate> {
     *     async execute() {
     *         await this.match({
     *             [Events.MessageCreate]: (message) => this.scan(message),
     *             [Events.MessageUpdate]: (_old, updated) => this.scan(updated)
     *         });
     *     }
     * }
     * ```
     */
    protected async match<
        Ret = never,
        Cases extends EventMatchCases<Names, Lens, Ret> = EventMatchCases<Names, Lens, Ret>
    >(cases: OnlyCases<Cases, EventMatchCases<Names, Lens, Ret>>): Promise<MatchResult<Ret, Cases>> {
        // getEvent() because this.event is typed never here
        return await runCase<MatchResult<Ret, Cases>>(this, cases, 'event', this.route, ...this.getEvent());
    }
}
