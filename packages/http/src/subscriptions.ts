import type { HttpLens } from '#handlers/HttpLens';
import type { EventDispatchedData, EventDispatchingData, UnhandledEventErrorData } from '@seedcord/core/internal';
import type { APIInteraction } from 'discord-api-types/v10';

declare module '@seedcord/core/internal' {
    interface DefaultSubscriptions {
        /** Triggered for every verified interaction before routing. */
        anyInteraction: {
            interaction: APIInteraction;
        };
        /** Triggered when a webhook event's dispatch throws past the fault boundary. */
        unhandledEventError: UnhandledEventErrorData<HttpLens>;
        /** Triggered before a webhook event's handlers run. An event without a registered handler never triggers it. */
        eventDispatching: EventDispatchingData<HttpLens>;
        /**
         * Published once a webhook event's handlers settle, pairing with `eventDispatching`. When the event
         * doesn't have a registered handler, neither key is published.
         */
        eventDispatched: EventDispatchedData<HttpLens>;
    }
}
