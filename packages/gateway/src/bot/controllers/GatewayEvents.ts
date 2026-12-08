import { PublishDefault } from '@seedcord/core/internal';

import { eventGateContext, eventOrigin } from '#bot/gates/context';
import { handleEventFault } from '#bot/handleEventFault';
import { deriveEventActor } from '#miscellaneous/deriveEventActor';

import type { GatewayLens } from '#handlers/GatewayLens';
import type { ValidNonInteractionKeys } from '#handlers/interactionTypes';
import type { Core } from '#interfaces/Core';
import type { DispatchContext, DispatchOrigin, EventDispatchResult, SubscriptionData } from '@seedcord/core';
import type { EventFault, EventTransport } from '@seedcord/core/internal';
import type { EventsConfig } from '@seedcord/types';
import type { Client, ClientEvents } from 'discord.js';

type Events = GatewayLens['events'];

export class GatewayEvents implements EventTransport<GatewayLens> {
    public readonly kind = 'gateway';
    public readonly folder: EventsConfig | undefined;

    constructor(
        public readonly core: Core,
        private readonly client: Client
    ) {
        this.folder = core.config.bot.events;
    }

    public listen<Name extends ValidNonInteractionKeys>(name: Name, listener: (args: Events[Name]) => void): void {
        this.client.on(name, (...args: ClientEvents[Name]) => listener(args));
    }

    public origin(args: Events[ValidNonInteractionKeys]): DispatchOrigin {
        return eventOrigin(deriveEventActor(args));
    }

    public gateContext<Name extends ValidNonInteractionKeys>(
        name: Name,
        args: Events[Name],
        dispatch: DispatchContext
    ): ReturnType<typeof eventGateContext> {
        return eventGateContext(name, args, this.core, dispatch);
    }

    public reportFault(caught: unknown, fault: EventFault): void {
        handleEventFault(caught, fault, this.core);
    }

    public dispatching<Name extends ValidNonInteractionKeys>(dispatchId: string, name: Name, args: Events[Name]): void {
        // justified: the generic key erases the per-event tuple and args matches name here
        const data = { dispatchId, name, args } as SubscriptionData<'eventDispatching'>;
        this.core.bus[PublishDefault]('eventDispatching', data);
    }

    public dispatched(
        dispatchId: string,
        name: ValidNonInteractionKeys,
        result: EventDispatchResult,
        durationMs: number
    ): void {
        this.core.bus[PublishDefault]('eventDispatched', {
            dispatchId,
            name,
            outcome: result.outcome,
            handlers: result.handlers.map(({ handler, outcome }) => ({ handler, outcome })),
            durationMs
        });
    }

    public unhandled(error: Error, name: ValidNonInteractionKeys): void {
        this.core.bus[PublishDefault]('unhandledEventError', { error, name });
    }
}
