import { apiFor } from './api';
import { BaseHandler } from './BaseHandler';
import { readerFor } from './InteractionReader';

import type { LensBrand } from '#decorators/brands';
import type { DispatchContext } from '#src/dispatch/DispatchContext';
import type { InteractionKind } from '#src/metadataKeys';
import type { HandlerLens } from './HandlerLens';
import type { API } from '@discordjs/core/http-only';

/**
 * The class every interaction handler and middleware extends. Don't extend it yourself. A decorator only
 * registers a class that extends one of the handler or middleware bases.
 *
 * @typeParam Lens - The transport types this handler reads through
 * @typeParam Event - The interaction type this handler processes
 */
export abstract class InteractionBase<
    Lens extends HandlerLens,
    Event extends Lens['interactions'][InteractionKind]
> extends BaseHandler<Event, Lens['core']> {
    // @Gated reads the handler's gate context off the lens
    /** @internal */
    declare readonly [LensBrand]?: Lens;

    protected constructor(event: Event, core: Lens['core'], dispatch: DispatchContext) {
        super(event, core, dispatch, 'interactions');
    }

    /** The user behind this interaction. It's never null, in a guild or in a DM. */
    protected get user(): Lens['user'] {
        return readerFor<Lens>(this.core).user(this.event);
    }

    /**
     * Typed Discord REST API (`@discordjs/core/http-only`) over `core.rest`, one instance per core.
     * The `api.interactions` callbacks skip the handler's sender, so the sender doesn't know the interaction
     * was acknowledged. The `no-raw-interaction-acks` rule flags them in handler classes.
     */
    protected get api(): API {
        return apiFor(this.core.rest);
    }
}
