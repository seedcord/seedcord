import { RepliableHandler } from '#src/handlers/RepliableHandler';

import type { MiddlewareKindsBrand } from '#decorators/brands';
import type { DispatchContext } from '#src/dispatch/DispatchContext';
import type { DispatchResult } from '#src/dispatch/dispatchResult';
import type { HandlerLens, SharedLens } from '#src/handlers/HandlerLens';
import type { MiddlewareRoute } from '#src/handlers/MiddlewareRoute';
import type { MiddlewareKind } from '#src/metadataKeys';
import type { Promisable } from 'type-fest';

/**
 * Extend this in a plugin whose interaction middleware runs on both transports. A bot extends its own
 * transport's `InteractionMiddleware`.
 *
 * Middleware runs after the dispatcher builds the handler and before the gates. It replies through the
 * handler's own sender. A reply from middleware then counts as the handler's first reply. Write the kinds
 * twice, in the generic and in `{ kinds }`. Several kinds give `this.event` a union. A catchall reads
 * every repliable kind.
 *
 * @typeParam Kind - One or more {@link InteractionKind} members. Defaults to every repliable kind.
 * @typeParam Lens - The transport types this middleware reads through. Each transport's class sets its own.
 * A plugin gets {@link SharedLens} by default. That default lets one class run on both transports.
 */
export abstract class InteractionMiddleware<
    in out Kind extends MiddlewareKind = MiddlewareKind,
    Lens extends HandlerLens = SharedLens
> extends RepliableHandler<Lens, Lens['interactions'][Kind]> {
    // @RegisterInteractionMiddleware checks its kinds against this. http's HandlerSlots type also uses it
    // to keep a middleware class out of the handler slots.
    /** @internal */
    declare readonly [MiddlewareKindsBrand]?: Kind;

    public constructor(
        event: Lens['interactions'][Kind],
        core: Lens['core'],
        dispatch: DispatchContext,
        sender: Lens['sender']
    ) {
        super(event, core, dispatch, sender);
    }

    /**
     * What started this dispatch: a slash command path like `config/set`, a context menu command's
     * name, or a custom-ID prefix. When the generic lists only slash or context menu kinds, your editor
     * offers your registered commands. It can still be any string since middleware also runs when the
     * interaction didn't match a handler, like on a deleted command that Discord still shows. For a custom ID that seedcord
     * didn't make, it can be empty or a cut-off piece of that ID.
     */
    declare protected readonly route: MiddlewareRoute<Kind>;

    /**
     * Runs once the handler settles, newest middleware first. A refusal or a throw still reaches it
     * since seedcord calls it on every middleware whose `execute()` started. Implement it to release
     * something this middleware took in `execute()`, such as a lock or an open span. Seedcord logs
     * a throw in here and doesn't rethrow it.
     *
     * @param result - How the dispatch ended. Either failure state has the thrown value on `caught`.
     *
     * @example
     * ```ts
     * // the base declares it. an implementation carries `override`.
     * override async after(result: DispatchResult) {
     *     this.lock.release();
     * }
     * ```
     */
    public after?(result: DispatchResult): Promisable<void>;
}
