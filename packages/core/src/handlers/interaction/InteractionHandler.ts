import { RepliableHandler } from '#src/handlers/RepliableHandler';

import type { ModalLike } from '#reply/BaseReplySender';
import type { DispatchContext } from '#src/dispatch/DispatchContext';
import type { HandlerLens, SharedLens } from '#src/handlers/HandlerLens';
import type { InteractionKind, MiddlewareKind } from '#src/metadataKeys';

type Repliable<Lens extends HandlerLens> = Lens['interactions'][MiddlewareKind];
type NonModal<Lens extends HandlerLens> = Exclude<Repliable<Lens>, Lens['interactions'][InteractionKind.Modal]>;

/**
 * The handler that every repliable handler class extends. It adds `showModal` to the reply members.
 *
 * For a handler that runs on both transports, extend {@link SlashHandler}, {@link UserContextMenuHandler},
 * {@link MessageContextMenuHandler}, {@link ButtonHandler}, {@link ModalHandler}, {@link MenuActionItemHandler},
 * or one of the select menu handlers from `@seedcord/core/handlers`. Each one reads through
 * {@link SharedLens}. That lens keeps only the fields both transports have.
 *
 * @typeParam Event - The interaction type this handler processes
 * @typeParam Lens - The transport types this handler reads through. Each transport's class sets its own.
 */
export abstract class InteractionHandler<Event, Lens extends HandlerLens = SharedLens> extends RepliableHandler<
    Lens,
    Event
> {
    // public because each transport's dispatcher constructs it. with RepliableHandler's protected ctor
    // inherited, the transport's HandlerConstructor type turns into never.
    constructor(event: Event, core: Lens['core'], dispatch: DispatchContext, sender: Lens['sender']) {
        super(event, core, dispatch, sender);
    }

    /**
     * Open a modal. Must be the initial response to this interaction. The modal kind rejects this call at
     * compile time (Discord forbids a modal in response to a modal).
     */
    protected showModal(this: InteractionHandler<NonModal<Lens>, Lens>, modal: ModalLike): Promise<void> {
        return this.sender.showModal(modal);
    }
}
