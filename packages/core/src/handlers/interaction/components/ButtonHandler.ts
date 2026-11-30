import { ComponentHandler } from './ComponentHandler';

import type { ComponentKindBrand } from '#decorators/brands';
import type { HandlerLens, SharedLens } from '#src/handlers/HandlerLens';
import type { InteractionKind } from '#src/metadataKeys';
import type { AnyCustomId } from '@seedcord/custom-id';

/**
 * Extend this in a plugin whose button handler runs on both transports. A bot extends its own transport's
 * `ButtonHandler`.
 *
 * Pass the same custom ID definitions to `@ButtonRoute` and to the generic. Read `this.params` for one
 * definition or `this.match` for several.
 *
 * @typeParam Defs - The custom ID definitions this handler decodes, e.g. `[typeof ApproveId]`.
 * @typeParam Lens - The transport types this handler reads through. Each transport's class sets its own.
 * A plugin gets {@link SharedLens} by default. That default lets one class run on both transports.
 */
export abstract class ButtonHandler<
    Defs extends readonly AnyCustomId[],
    Lens extends HandlerLens = SharedLens
> extends ComponentHandler<Lens['interactions'][InteractionKind.Button], Defs, Lens> {
    // @ButtonRoute reads this to reject a handler of another kind
    /** @internal */
    declare readonly [ComponentKindBrand]?: InteractionKind.Button;
}
