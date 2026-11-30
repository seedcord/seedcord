import { SlashHandler as CoreSlashHandler } from '@seedcord/core/handlers';
import { HandlerTransport } from '@seedcord/core/internal';

import type { GatewayLens } from '#handlers/GatewayLens';
import type { SlashRegistry } from '@seedcord/core';
import type { CacheFor, WithCache } from '@seedcord/core/internal';
import type { CacheType } from 'discord.js';

/**
 * Base class for a chat-input (slash) command handler.
 *
 * Pass the route from the generated registry as the generic, the same string as `@SlashRoute`, then read
 * `this.options` for a single command or `this.match` for several. You build the command with plain
 * discord.js. `seedcord codegen` reads its `toJSON()` to type these options.
 *
 * @typeParam Route - One or more route keys from {@link SlashRegistry}, e.g. `'ban'` or `'ban' | 'kick'`.
 * @typeParam Cache - The interaction cache state. The command's contexts set it.
 *
 * @example
 * ```ts
 * \@SlashRoute('ban')
 * class BanHandler extends SlashHandler<'ban'> {
 *     async execute() {
 *         const target = this.options.getUser('target'); // User
 *         const reason = this.options.getString('reason'); // string | null
 *     }
 * }
 * ```
 */
export abstract class SlashHandler<
    Route extends keyof SlashRegistry,
    Cache extends CacheType = CacheFor<Route>
> extends CoreSlashHandler<Route, WithCache<GatewayLens, Cache>> {
    /** @internal */
    public static override readonly [HandlerTransport] = 'gateway';
}
