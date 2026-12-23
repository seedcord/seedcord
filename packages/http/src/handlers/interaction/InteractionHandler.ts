import { InteractionHandler as CoreInteractionHandler } from '@seedcord/core/handlers';
import { HandlerTransport } from '@seedcord/core/internal';

import type { HttpLens } from '#handlers/HttpLens';
import type { Repliables } from '#handlers/interactionTypes';

/**
 * Base class for `interactions.unhandled`. seedcord sends it every interaction that lacks a handler, except
 * autocomplete. It has the reply members and `showModal`.
 *
 * For a handler with a route, extend {@link SlashHandler}, {@link UserContextMenuHandler},
 * {@link MessageContextMenuHandler}, {@link ButtonHandler}, {@link ModalHandler}, {@link MenuActionItemHandler},
 * or one of the select menu handlers. Those classes type `this.options` or `this.params` for their route.
 *
 * @typeParam Event - The repliable interaction type this handler processes
 */
export abstract class InteractionHandler<Event extends Repliables> extends CoreInteractionHandler<Event, HttpLens> {
    /** @internal */
    public static override readonly [HandlerTransport] = 'http';
}
