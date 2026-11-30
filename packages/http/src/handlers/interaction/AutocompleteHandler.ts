import { AutocompleteHandler as CoreAutocompleteHandler } from '@seedcord/core/handlers';
import { HandlerTransport } from '@seedcord/core/internal';

import type { HttpLens } from '#handlers/HttpLens';
import type { SlashRegistry } from '@seedcord/core';

/**
 * Base class for an autocomplete handler on the HTTP transport.
 *
 * Pass the command route(s) from the generated registry as the generic. Branch on the focused field with
 * `this.match`, read already-entered sibling options with `this.options`, and read the selected command's
 * path from `this.route`.
 *
 * @typeParam Route - One or more route keys from {@link SlashRegistry}, e.g. `'search'`.
 */
export abstract class AutocompleteHandler<Route extends keyof SlashRegistry> extends CoreAutocompleteHandler<
    Route,
    HttpLens
> {
    /** @internal */
    public static override readonly [HandlerTransport] = 'http';
}
