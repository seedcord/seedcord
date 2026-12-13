import { TypedEventEmitter } from '@seedcord/event-emitter';

import { waitUntil } from './requestScope';

import type { EventMap } from '@seedcord/event-emitter';
import type { Logger } from '@seedcord/logger';

type EventKey<Events extends EventMap<Events>> = Parameters<TypedEventEmitter<Events>['emit']>[0];

export class RequestScopedEmitter<Events extends EventMap<Events>> extends TypedEventEmitter<Events> {
    constructor(private readonly logger: Logger) {
        super();
    }

    public deliver<Key extends EventKey<Events>>(event: Key, ...args: Events[Key]): void {
        this.emitSafe(event, ...args);
    }

    // waitUntil keeps each run alive after seedcord has already answered the request
    protected override onListenerRun(run: Promise<void>): void {
        waitUntil(run);
    }

    protected override onListenerError(error: unknown, event: string | symbol): void {
        this.logger.error(`listener for ${String(event)} threw`, error);
    }
}
