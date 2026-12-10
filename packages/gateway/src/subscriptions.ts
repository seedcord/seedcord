import type { GatewayLens } from '#handlers/GatewayLens';
import type { EventDispatchedData, EventDispatchingData, UnhandledEventErrorData } from '@seedcord/core/internal';
import type { Interaction } from 'discord.js';

declare module '@seedcord/core/internal' {
    interface DefaultSubscriptions {
        /** Triggered when an event dispatch throws past the fault boundary. */
        unhandledEventError: UnhandledEventErrorData<GatewayLens>;
        /** Triggered before an event's handlers run. An event without a registered handler never triggers it. */
        eventDispatching: EventDispatchingData<GatewayLens>;
        /**
         * Published once an event's handlers settle, pairing with `eventDispatching`. When the event
         * doesn't have a registered handler, neither key is published.
         */
        eventDispatched: EventDispatchedData<GatewayLens>;
        /** Triggered for every interaction the bot receives before routing. */
        anyInteraction: {
            interaction: Interaction;
        };
    }
}
