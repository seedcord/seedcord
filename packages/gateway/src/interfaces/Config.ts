import type { InteractionHandler } from '#handlers/interaction/InteractionHandler';
import type { Repliables } from '#handlers/interactionTypes';
import type { BotConfig, EventsConfig, InteractionsConfig, ServerHostConfig, TypedConstructor } from '@seedcord/types';
import type { ClientOptions } from 'discord.js';

type UnhandledHandler = TypedConstructor<typeof InteractionHandler<Repliables>>;

/**
 * The gateway transport's bot configuration, the shared {@link BotConfig} plus the pieces only a
 * gateway bot has, the discord.js client options and the gateway event handlers.
 */
export interface GatewayBotConfig extends BotConfig {
    interactions?: InteractionsConfig<UnhandledHandler>;

    /**
     * Passed directly to the discord.js `Client` constructor.
     */
    clientOptions: ClientOptions;

    /**
     * The folder that seedcord loads your event handlers from. Skip it
     * if you don't have any.
     */
    events?: EventsConfig;
}

/**
 * The gateway transport's configuration, what the {@link Seedcord} constructor takes.
 */
export interface GatewayConfig extends ServerHostConfig {
    bot: GatewayBotConfig;
}
