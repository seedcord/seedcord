import { ButtonHandler as CoreButtonHandler } from '@seedcord/core/handlers';
import { HandlerTransport } from '@seedcord/core/internal';

import type { GatewayLens } from '#handlers/GatewayLens';
import type { WithCache } from '@seedcord/core/internal';
import type { AnyCustomId } from '@seedcord/custom-id';
import type { CacheType } from 'discord.js';

/**
 * Base class for a button interaction handler.
 *
 * Register the customId definitions this handler decodes with `@ButtonRoute`, list the same ones in the
 * generic, then read `this.params` for a single route or `this.match` for several. Reply through the handler
 * members, or rewrite the source message with `this.update`. Passing different definitions to the decorator
 * and the generic is a compile error.
 *
 * @typeParam Defs - The customId definitions this handler decodes, e.g. `[typeof ApproveId]`.
 * @typeParam Cache - The interaction cache state, `'cached'` by default.
 *
 * @example
 * ```ts
 * \@ButtonRoute(ApproveId)
 * class ApproveButton extends ButtonHandler<[typeof ApproveId]> {
 *     async execute() {
 *         const { userId } = this.params;
 *         await this.reply(`approved <@${userId}>`);
 *     }
 * }
 * ```
 */
export abstract class ButtonHandler<
    Defs extends readonly AnyCustomId[],
    Cache extends CacheType = 'cached'
> extends CoreButtonHandler<Defs, WithCache<GatewayLens, Cache>> {
    /** @internal */
    public static override readonly [HandlerTransport] = 'gateway';
}
