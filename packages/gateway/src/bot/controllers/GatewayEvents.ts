import {
    eventDispatchedData,
    eventDispatchingData,
    PublishDefault,
    reportWebhookFault,
    webhookEventGate,
    webhookOrigin
} from '@seedcord/core/internal';

import { eventGateContext, eventOrigin } from '#bot/gates/context';
import { handleEventFault } from '#bot/handleEventFault';
import { isWebhookEvent } from '#handlers/interactionTypes';
import { deriveEventActor } from '#miscellaneous/deriveEventActor';

import type { GatewayLens } from '#handlers/GatewayLens';
import type { GatewayEventName, GatewayWebhookEventName, ValidNonInteractionKeys } from '#handlers/interactionTypes';
import type { Core } from '#interfaces/Core';
import type { DispatchContext, DispatchOrigin, EventDispatchResult } from '@seedcord/core';
import type { EventFault, EventTransport, WebhookEventSource } from '@seedcord/core/internal';
import type { EventsConfig } from '@seedcord/types';
import type { Client, ClientEvents } from 'discord.js';

type Events = GatewayLens['events'];

type EventCall =
    | { [Name in GatewayWebhookEventName]: { webhook: true; name: Name; args: Events[Name] } }[GatewayWebhookEventName]
    | { webhook: false; name: ValidNonInteractionKeys; args: ClientEvents[ValidNonInteractionKeys] };

function callOf(name: GatewayEventName, args: Events[GatewayEventName]): EventCall {
    // safe because the dispatcher passes each event's own args with its name. A union name loses that link
    return (isWebhookEvent(name) ? { webhook: true, name, args } : { webhook: false, name, args }) as EventCall;
}

// discord.js events come over the websocket. Discord POSTs the two application events to the web server
export class GatewayEvents implements EventTransport<GatewayLens> {
    public readonly kind = 'gateway';
    public readonly folder: EventsConfig | undefined;

    constructor(
        public readonly core: Core,
        private readonly client: Client,
        private readonly webhooks: WebhookEventSource
    ) {
        this.folder = core.config.bot.events;
    }

    public listen<Name extends GatewayEventName>(name: Name, listener: (args: Events[Name]) => Promise<void>): void {
        // safe because each listener gets the args of the event it was attached for
        const forAnyEvent = listener as (args: Events[GatewayEventName]) => Promise<void>;
        const event: GatewayEventName = name;
        if (isWebhookEvent(event)) this.webhooks.on(event, (...args) => forAnyEvent(args));
        else this.onClient(event, forAnyEvent);
    }

    private onClient<Name extends ValidNonInteractionKeys>(
        name: Name,
        listener: (args: ClientEvents[Name]) => Promise<void>
    ): void {
        // nothing awaits the run because the dispatcher reports its own failures
        this.client.on(name, (...args: ClientEvents[Name]) => void listener(args));
    }

    public origin(name: GatewayEventName, args: Events[GatewayEventName]): DispatchOrigin {
        const call = callOf(name, args);
        return call.webhook ? webhookOrigin(call.args) : eventOrigin(deriveEventActor(call.args));
    }

    public gateContext(
        name: GatewayEventName,
        args: Events[GatewayEventName],
        dispatch: DispatchContext
    ): GatewayLens['eventGate'] {
        const call = callOf(name, args);
        return call.webhook
            ? webhookEventGate(this.core, call.name, call.args, dispatch)
            : eventGateContext(call.name, call.args, this.core, dispatch);
    }

    public reportFault(caught: unknown, fault: EventFault<Events>): void {
        const call = callOf(fault.name, fault.args);
        if (call.webhook) reportWebhookFault(caught, this.core, { ...fault, ...call });
        else handleEventFault(caught, { ...fault, ...call }, this.core);
    }

    public dispatching<Name extends GatewayEventName>(dispatchId: string, name: Name, args: Events[Name]): void {
        this.core.bus[PublishDefault](
            'eventDispatching',
            eventDispatchingData<GatewayLens, Name>(dispatchId, name, args)
        );
    }

    public dispatched(
        dispatchId: string,
        name: GatewayEventName,
        result: EventDispatchResult,
        durationMs: number
    ): void {
        this.core.bus[PublishDefault](
            'eventDispatched',
            eventDispatchedData<GatewayLens>(dispatchId, name, result, durationMs)
        );
    }

    public unhandled(error: Error, name: GatewayEventName): void {
        this.core.bus[PublishDefault]('unhandledEventError', { error, name });
    }
}
