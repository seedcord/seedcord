import { SlashHandler as CoreSlashHandler } from '@seedcord/core/handlers';
import { HandlerTransport } from '@seedcord/core/internal';

import type { HttpLens } from '#handlers/HttpLens';
import type { SlashRegistry } from '@seedcord/core';

/**
 * Base class for a chat-input (slash) command handler on the HTTP transport.
 *
 * Pass the route from the generated registry as the generic, then read `this.options` for a single
 * command or `this.match` for several. You build the command with plain discord.js. `seedcord codegen`
 * reads its `toJSON()` to type these options. Rich kinds resolve from the interaction's `resolved` data.
 *
 * @typeParam Route - One or more route keys from {@link SlashRegistry}, e.g. `'ban'` or `'ban' | 'kick'`.
 */
export abstract class SlashHandler<Route extends keyof SlashRegistry> extends CoreSlashHandler<Route, HttpLens> {
    /** @internal */
    public static override readonly [HandlerTransport] = 'http';
}
