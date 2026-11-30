import { AutocompleteHandler as CoreAutocompleteHandler } from '@seedcord/core/handlers';
import { HandlerTransport } from '@seedcord/core/internal';

import type { GatewayLens } from '#handlers/GatewayLens';
import type { SlashRegistry } from '@seedcord/core';
import type { CacheFor, WithCache } from '@seedcord/core/internal';
import type { CacheType } from 'discord.js';

/**
 * Base class for a Discord autocomplete handler.
 *
 * Pass the command route(s) from the generated registry as the generic, the same string(s) as
 * `@AutocompleteRoute`. Branch on the focused field with `this.match`, read already-entered sibling options
 * with `this.options`, and read the selected command's path from `this.route`.
 *
 * @typeParam Route - One or more route keys from {@link SlashRegistry}, e.g. `'search'` or `'search' | 'find'`.
 * @typeParam Cache - The interaction cache state. The command's contexts set it.
 *
 * @example
 * ```ts
 * \@AutocompleteRoute('search')
 * class SearchAutocomplete extends AutocompleteHandler<'search'> {
 *     async execute() {
 *         await this.match({
 *             query: (value, respond) => respond([{ name: value, value }])
 *         });
 *     }
 * }
 * ```
 */
export abstract class AutocompleteHandler<
    Route extends keyof SlashRegistry,
    Cache extends CacheType = CacheFor<Route>
> extends CoreAutocompleteHandler<Route, WithCache<GatewayLens, Cache>> {
    /** @internal */
    public static override readonly [HandlerTransport] = 'gateway';
}
