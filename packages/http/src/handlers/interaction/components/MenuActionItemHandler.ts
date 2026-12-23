import { MenuActionItemHandler as CoreMenuActionItemHandler } from '@seedcord/core/handlers';
import { HandlerTransport } from '@seedcord/core/internal';

import type { HttpLens } from '#handlers/HttpLens';
import type { AnyCustomId } from '@seedcord/custom-id';

/**
 * Base class for a menu action item handler on the HTTP transport.
 *
 * Pass `@MenuActionItemRoute` the customId definitions of the menu items that this handler decodes, list
 * the same ones in the generic, then read `this.params` for a single route or `this.match` for several.
 * Reply through the handler members, or rewrite the source message with `this.update`. If you pass
 * different definitions to the decorator and the generic, the code doesn't compile.
 *
 * @typeParam Defs - The customId definitions this handler decodes, e.g. `[typeof ArchiveId]`.
 */
export abstract class MenuActionItemHandler<Defs extends readonly AnyCustomId[]> extends CoreMenuActionItemHandler<
    Defs,
    HttpLens
> {
    /** @internal */
    public static override readonly [HandlerTransport] = 'http';
}
