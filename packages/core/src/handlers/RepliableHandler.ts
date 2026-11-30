import { InteractionBase } from './InteractionBase';

import type { DispatchContext } from '#src/dispatch/DispatchContext';
import type { MiddlewareKind } from '#src/metadataKeys';
import type { HandlerLens } from './HandlerLens';
import type { DeferOpts, ReplyResponse, SendOpts } from '@seedcord/types';

/**
 * Any handler or middleware that can reply to its interaction. Take this type to accept one from outside the
 * class, the way `Paginator` does. Every reply member calls through {@link RepliableHandler.sender}.
 *
 * @typeParam Lens - The transport types this handler reads through
 * @typeParam Event - The repliable interaction type this handler processes
 */
export abstract class RepliableHandler<
    Lens extends HandlerLens,
    Event extends Lens['interactions'][MiddlewareKind]
> extends InteractionBase<Lens, Event> {
    /**
     * Sends this interaction's replies and tracks whether it was acknowledged. The handler and each of its
     * middleware share one sender. To reply from outside the class, pass the handler.
     */
    public readonly sender: Lens['sender'];

    protected constructor(event: Event, core: Lens['core'], dispatch: DispatchContext, sender: Lens['sender']) {
        super(event, core, dispatch);
        this.sender = sender;
    }

    /** Send the initial response, exactly once. */
    protected reply(response: ReplyResponse<Lens['native']> | string, opts?: SendOpts): Promise<Lens['message']> {
        return this.sender.reply(response, opts);
    }

    /** Show a "thinking" placeholder, then fill it later with {@link edit}. */
    protected defer(opts?: DeferOpts): Promise<void> {
        return this.sender.defer(opts);
    }

    /** Send a new message once the interaction is acknowledged. After {@link defer}, the first one fills the placeholder. */
    protected followUp(response: ReplyResponse<Lens['native']> | string, opts?: SendOpts): Promise<Lens['message']> {
        return this.sender.followUp(response, opts);
    }

    /** Rewrite the initial reply or deferred placeholder. The targeted form rewrites a message a prior send returned. */
    protected edit(response: ReplyResponse<Lens['native']> | string): Promise<Lens['message']>;
    protected edit(target: Lens['message'], response: ReplyResponse<Lens['native']> | string): Promise<Lens['message']>;
    protected edit(
        targetOrResponse: Lens['message'] | ReplyResponse<Lens['native']> | string,
        maybeResponse?: ReplyResponse<Lens['native']> | string
    ): Promise<Lens['message']> {
        // justified: the overloads narrow targetOrResponse to a response once maybeResponse is absent
        if (maybeResponse === undefined) {
            return this.sender.edit(targetOrResponse as ReplyResponse<Lens['native']> | string);
        }
        // justified: the overloads narrow targetOrResponse to a target message once maybeResponse is defined
        return this.sender.edit(targetOrResponse as Lens['message'], maybeResponse);
    }

    /** Calls {@link reply} if nothing went out yet and {@link followUp} after that. */
    protected send(response: ReplyResponse<Lens['native']> | string, opts?: SendOpts): Promise<Lens['message']> {
        return this.sender.send(response, opts);
    }

    /** Delete the initial reply or deferred placeholder. Pass a target to delete a message a prior send returned. */
    protected delete(target?: Lens['message']): Promise<void> {
        return target === undefined ? this.sender.delete() : this.sender.delete(target);
    }
}
