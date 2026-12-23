import { ComponentHandler } from './ComponentHandler';

import type { ComponentKindBrand } from '#decorators/brands';
import type { HandlerLens, SharedLens } from '#src/handlers/HandlerLens';
import type { InteractionKind } from '#src/metadataKeys';
import type { AnyCustomId } from '@seedcord/custom-id';

/**
 * Extend this in a plugin whose menu action item handler runs on both transports. A bot extends its own
 * transport's `MenuActionItemHandler`.
 *
 * Pass the same custom ID definitions to `@MenuActionItemRoute` and to the generic. Read `this.params` for one
 * definition or `this.match` for several.
 *
 * @typeParam Defs - The custom ID definitions this handler decodes, e.g. `[typeof ArchiveId]`.
 * @typeParam Lens - The transport types this handler reads through. Each transport's class sets its own.
 * A plugin gets {@link SharedLens} by default. With that default, one class runs on both transports.
 */
export abstract class MenuActionItemHandler<
    Defs extends readonly AnyCustomId[],
    Lens extends HandlerLens = SharedLens
> extends ComponentHandler<Lens['interactions'][InteractionKind.MenuActionItem], Defs, Lens> {
    // @MenuActionItemRoute reads this to reject a handler of another kind
    /** @internal */
    declare readonly [ComponentKindBrand]?: InteractionKind.MenuActionItem;
}
