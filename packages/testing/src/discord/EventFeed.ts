import { TypedEventEmitter } from '@seedcord/event-emitter';

import type { GatewayDispatchEvents } from 'discord-api-types/v10';

type FeedEvent = [event: GatewayDispatchEvents, data: object];

export type EventListener = (...args: FeedEvent) => void;

export class EventFeed {
    private readonly emitter = new TypedEventEmitter<{ dispatch: FeedEvent }>();
    private isSilent = false;

    constructor(private readonly afterEvent: () => void) {}

    public listen(listener: EventListener): () => void {
        this.emitter.on('dispatch', listener);
        return () => void this.emitter.off('dispatch', listener);
    }

    public emit(...event: FeedEvent): void {
        if (this.isSilent) return;
        this.emitter.emit('dispatch', ...event);
        this.afterEvent();
    }

    public silence<Result>(change: () => Result): Result {
        this.isSilent = true;
        try {
            return change();
        } finally {
            this.isSilent = false;
        }
    }
}
