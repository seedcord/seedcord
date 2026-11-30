import { ModalHandler as CoreModalHandler } from '@seedcord/core/handlers';
import { HandlerTransport } from '@seedcord/core/internal';

import type { GatewayLens } from '#handlers/GatewayLens';
import type { WithCache } from '@seedcord/core/internal';
import type { AnyCustomId } from '@seedcord/custom-id';
import type { CacheType } from 'discord.js';

/**
 * Base class for a modal submit handler.
 *
 * Register the customId definitions this handler decodes with `@ModalRoute`, list the same ones in the
 * generic, then read `this.params` for a single route or `this.match` for several. Read the submitted
 * inputs from `this.fields`. Reply through the handler members. `showModal` fails compilation on this kind
 * because Discord forbids opening a modal in response to a modal.
 *
 * @typeParam Defs - The customId definitions this handler decodes, e.g. `[typeof ConfigId]`.
 * @typeParam Cache - The interaction cache state, `'cached'` by default.
 *
 * @example
 * ```ts
 * \@ModalRoute(ConfigId)
 * class ConfigModal extends ModalHandler<[typeof ConfigId]> {
 *     async execute() {
 *         const { guildId } = this.params;
 *         const name = this.fields.getTextInputValue('name');
 *         await this.reply(`saved ${name} for ${guildId}`);
 *     }
 * }
 * ```
 */
export abstract class ModalHandler<
    Defs extends readonly AnyCustomId[],
    Cache extends CacheType = 'cached'
> extends CoreModalHandler<Defs, WithCache<GatewayLens, Cache>> {
    /** @internal */
    public static override readonly [HandlerTransport] = 'gateway';
}
