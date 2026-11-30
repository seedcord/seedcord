import { ModalHandler as CoreModalHandler } from '@seedcord/core/handlers';
import { HandlerTransport } from '@seedcord/core/internal';

import type { HttpLens } from '#handlers/HttpLens';
import type { AnyCustomId } from '@seedcord/custom-id';

/**
 * Base class for a modal submit handler on the HTTP transport.
 *
 * Register the customId definitions this handler decodes with `@ModalRoute` and list the same ones in the
 * generic. Read the submitted inputs from `this.fields`. Reply through the handler members. `showModal`
 * fails compilation on this kind because Discord forbids opening a modal in response to a modal.
 *
 * @typeParam Defs - The customId definitions this handler decodes, e.g. `[typeof ConfigId]`.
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
export abstract class ModalHandler<Defs extends readonly AnyCustomId[]> extends CoreModalHandler<Defs, HttpLens> {
    /** @internal */
    public static override readonly [HandlerTransport] = 'http';
}
