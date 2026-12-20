import { MenuActionItemHandler as CoreMenuActionItemHandler } from '@seedcord/core/handlers';
import { HandlerTransport } from '@seedcord/core/internal';

import type { GatewayLens } from '#handlers/GatewayLens';
import type { WithCache } from '@seedcord/core/internal';
import type { AnyCustomId } from '@seedcord/custom-id';
import type { CacheType } from 'discord.js';

/**
 * Base class for a handler of menu action items, the items in an overflow menu.
 *
 * Pass `@MenuActionItemRoute` the customId definitions of the items that this handler decodes, list the same
 * ones in the generic, then read `this.params` for a single route or `this.match` for several. Reply through the
 * handler members, or rewrite the source message with `this.update`. If you pass different definitions to the
 * decorator and the generic, the code doesn't compile.
 *
 * @typeParam Defs - The customId definitions this handler decodes, e.g. `[typeof ArchiveId]`.
 * @typeParam Cache - The interaction cache state, `'cached'` by default.
 *
 * @example
 * ```ts
 * \@MenuActionItemRoute(ArchiveId)
 * class Archive extends MenuActionItemHandler<[typeof ArchiveId]> {
 *     async execute() {
 *         await this.reply(`archived <#${this.params.threadId}>`);
 *     }
 * }
 * ```
 */
export abstract class MenuActionItemHandler<
    Defs extends readonly AnyCustomId[],
    Cache extends CacheType = 'cached'
> extends CoreMenuActionItemHandler<Defs, WithCache<GatewayLens, Cache>> {
    /** @internal */
    public static override readonly [HandlerTransport] = 'gateway';
}
