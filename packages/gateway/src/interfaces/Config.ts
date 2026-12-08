import type { InteractionHandler } from '#handlers/interaction/InteractionHandler';
import type { Repliables } from '#handlers/interactionTypes';
import type { BotConfig, InteractionsConfig, ServerHostConfig, TypedConstructor } from '@seedcord/types';
import type { ClientOptions } from 'discord.js';

type UnhandledHandler = TypedConstructor<typeof InteractionHandler<Repliables>>;

/**
 * Djs Events handlers
 */
export interface EventsConfig {
    /**
     * Path to dir containing event handlers. Pass `null` if the bot only runs the event handlers that
     * its plugins contribute.
     */
    path: string | null;
    /**
     * Path to your event middleware folder. It can be a folder inside `path`. seedcord loads its files
     * as middleware only.
     */
    middlewares?: string;
}

/**
 * The gateway transport's bot configuration, the shared {@link BotConfig} plus the pieces only a
 * gateway bot has, the discord.js client options and the gateway event handlers.
 */
export interface GatewayBotConfig extends BotConfig {
    interactions: InteractionsConfig<UnhandledHandler>;

    /**
     * Passed directly to the discord.js `Client` constructor.
     */
    clientOptions: ClientOptions;

    /**
     * Your event handlers folder. Leave it out if your bot
     * doesn't have event handlers of its own.
     */
    events?: EventsConfig;
}

/**
 * The gateway transport's configuration, what the {@link Seedcord} constructor takes.
 */
export interface GatewayConfig extends ServerHostConfig {
    bot: GatewayBotConfig;
}
