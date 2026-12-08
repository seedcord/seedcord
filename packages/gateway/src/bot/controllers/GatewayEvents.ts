import { eventDispatchedData, eventDispatchingData, PublishDefault } from '@seedcord/core/internal';

import { eventGateContext, eventOrigin } from '#bot/gates/context';
import { handleEventFault } from '#bot/handleEventFault';
import { deriveEventActor } from '#miscellaneous/deriveEventActor';

import type { GatewayLens } from '#handlers/GatewayLens';
import type { ValidNonInteractionKeys } from '#handlers/interactionTypes';
import type { Core } from '#interfaces/Core';
import type { DispatchContext, DispatchOrigin, EventDispatchResult } from '@seedcord/core';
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

    public listen<Name extends ValidNonInteractionKeys>(
        name: Name,
        listener: (args: Events[Name]) => Promise<void>
    ): void {
        // nothing awaits the run because the dispatcher reports its own failures
        this.client.on(name, (...args: ClientEvents[Name]) => void listener(args));
    }

    public origin(args: Events[ValidNonInteractionKeys]): DispatchOrigin {
        return eventOrigin(deriveEventActor(args));
    }

    public gateContext<Name extends ValidNonInteractionKeys>(
        name: Name,
        args: Events[Name],
        dispatch: DispatchContext
    ): GatewayLens['eventGate'] {
        return eventGateContext(name, args, this.core, dispatch);
    }

    public reportFault(caught: unknown, fault: EventFault<GatewayLens>): void {
        handleEventFault(caught, fault, this.core);
    }

    public dispatching<Name extends ValidNonInteractionKeys>(dispatchId: string, name: Name, args: Events[Name]): void {
        this.core.bus[PublishDefault](
            'eventDispatching',
            eventDispatchingData<GatewayLens, Name>(dispatchId, name, args)
        );
    }

    public dispatched(
        dispatchId: string,
        name: ValidNonInteractionKeys,
        result: EventDispatchResult,
        durationMs: number
    ): void {
        this.core.bus[PublishDefault](
            'eventDispatched',
            eventDispatchedData<GatewayLens>(dispatchId, name, result, durationMs)
        );
    }

    public unhandled(error: Error, name: ValidNonInteractionKeys): void {
        this.core.bus[PublishDefault]('unhandledEventError', { error, name });
    }
}
