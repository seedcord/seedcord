import { PublishDefault } from '@seedcord/core/internal';

import { eventGateContext, eventOrigin } from '#bot/gates/context';
import { handleEventFault } from '#bot/handleEventFault';
import { reportEventDispatched, reportEventDispatching } from '#bot/reportEventDispatch';
import { deriveEventActor } from '#miscellaneous/deriveEventActor';

import type { GatewayLens } from '#handlers/GatewayLens';
import type { Core } from '#interfaces/Core';
import type { EventTransport } from '@seedcord/core/internal';
import type { Client, ClientEvents } from 'discord.js';

export function gatewayEvents(core: Core, client: Client): EventTransport<GatewayLens> {
    return {
        core,
        kind: 'gateway',
        folder: core.config.bot.events,
        listen: (name, listener) => {
            client.on(name, (...args: ClientEvents[typeof name]) => listener(args));
        },
        origin: (args) => eventOrigin(deriveEventActor(args)),
        gateContext: (name, args, dispatch) => eventGateContext(name, args, core, dispatch),
        reportFault: (caught, fault) => handleEventFault(caught, fault, core),
        dispatching: (dispatchId, name, args) => reportEventDispatching(core, dispatchId, name, args),
        dispatched: (dispatchId, name, result, durationMs) =>
            reportEventDispatched(core, dispatchId, name, result, durationMs),
        unhandled: (error, name) => core.bus[PublishDefault]('unhandledEventError', { error, name })
    };
}
