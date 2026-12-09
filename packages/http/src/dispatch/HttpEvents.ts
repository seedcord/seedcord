import {
    eventDispatchedData,
    eventDispatchingData,
    PublishDefault,
    reportWebhookFault,
    webhookEventGate,
    webhookOrigin
} from '@seedcord/core/internal';

import type { HttpLens } from '#handlers/HttpLens';
import type { Core } from '#interfaces/Core';
import type { DispatchContext, DispatchOrigin, EventDispatchResult, WebhookEventName } from '@seedcord/core';
import type { EventFault, EventTransport, WebhookEventSource } from '@seedcord/core/internal';
import type { EventsConfig } from '@seedcord/types';

type Events = HttpLens['events'];

// an http bot only receives the webhook events that Discord POSTs to it
export class HttpEvents implements EventTransport<HttpLens> {
    public readonly kind = 'http';
    public readonly folder: EventsConfig | undefined;

    constructor(
        public readonly core: Core,
        private readonly source: WebhookEventSource
    ) {
        this.folder = core.config.bot.events;
    }

    public listen<Name extends WebhookEventName>(name: Name, listener: (args: Events[Name]) => Promise<void>): void {
        this.source.on(name, (...args) => listener(args));
    }

    public origin(_name: WebhookEventName, args: Events[WebhookEventName]): DispatchOrigin {
        return webhookOrigin(args);
    }

    public gateContext<Name extends WebhookEventName>(
        name: Name,
        args: Events[Name],
        dispatch: DispatchContext
    ): HttpLens['eventGate'] {
        return webhookEventGate(this.core, name, args, dispatch);
    }

    public reportFault(caught: unknown, fault: EventFault<Events>): void {
        reportWebhookFault(caught, this.core, fault);
    }

    public dispatching<Name extends WebhookEventName>(dispatchId: string, name: Name, args: Events[Name]): void {
        this.core.bus[PublishDefault]('eventDispatching', eventDispatchingData<HttpLens, Name>(dispatchId, name, args));
    }

    public dispatched(
        dispatchId: string,
        name: WebhookEventName,
        result: EventDispatchResult,
        durationMs: number
    ): void {
        this.core.bus[PublishDefault](
            'eventDispatched',
            eventDispatchedData<HttpLens>(dispatchId, name, result, durationMs)
        );
    }

    public unhandled(error: Error, name: WebhookEventName): void {
        this.core.bus[PublishDefault]('unhandledEventError', { error, name });
    }
}
