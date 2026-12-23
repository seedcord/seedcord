import { InteractionHandler as CoreInteractionHandler } from '@seedcord/core/handlers';
import { HandlerTransport } from '@seedcord/core/internal';

import type { GatewayLens } from '#handlers/GatewayLens';
import type { Repliables } from '#src/handlers/interactionTypes';

/**
 * Base class for `interactions.unhandled`. seedcord sends it every interaction that lacks a handler, except
 * autocomplete. It has the reply members and `showModal`.
 *
 * For a handler with a route, extend {@link SlashHandler}, {@link UserContextMenuHandler},
 * {@link MessageContextMenuHandler}, {@link ButtonHandler}, {@link ModalHandler}, {@link MenuActionItemHandler},
 * or one of the select menu handlers. Those classes type `this.options` or `this.params` for their route.
 *
 * @typeParam Repliable - The interaction type this handler processes
 */
export abstract class InteractionHandler<Repliable extends Repliables> extends CoreInteractionHandler<
    Repliable,
    GatewayLens
> {
    /** @internal */
    public static override readonly [HandlerTransport] = 'gateway';
}
