import {
    eventDispatchedData,
    eventDispatchingData,
    FaultBoundary,
    PublishDefault,
    webhookActors,
    webhookFaultReport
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
        this.source.listen(name, listener);
    }

    public origin(args: Events[WebhookEventName]): DispatchOrigin {
        const { user: _user, guild: _guild, ...origin } = webhookActors(args);
        return origin;
    }

    public gateContext<Name extends WebhookEventName>(
        name: Name,
        args: Events[Name],
        dispatch: DispatchContext
    ): HttpLens['eventGate'] {
        return {
            kind: 'event',
            core: this.core,
            dispatch,
            eventName: name,
            payload: args,
            ...webhookActors(args),
            memberRoleIds: [],
            memberPermissions: null
        };
    }

    public reportFault(caught: unknown, { name, handlerName, args, dispatch }: EventFault<HttpLens>): void {
        const boundary = new FaultBoundary(this.core, this.core.config.errors?.ignoreEventApiCodes, dispatch, () =>
            webhookFaultReport(name, handlerName, args)
        );
        boundary.report(caught);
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
