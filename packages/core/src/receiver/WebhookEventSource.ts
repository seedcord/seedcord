import { TypedEventEmitter } from '@seedcord/event-emitter';

import { lazyLogger } from '#src/miscellaneous/lazyLogger';
import { waitUntil } from '#src/requestScope';

import { WEBHOOK_EVENT_TYPES } from './webhookEventTypes';

import type { WebhookEventName, WebhookEventPayloads } from './WebhookEvents';
import type { ApplicationWebhookEventType } from 'discord-api-types/v10';

const logger = lazyLogger('Events', { channel: 'events' });

export class WebhookEventSource extends TypedEventEmitter<WebhookEventPayloads> {
    private readonly newTypeListeners = new Set<() => void>();

    public onNewType(listener: () => void): void {
        this.newTypeListeners.add(listener);
    }

    public get hasListeners(): boolean {
        return this.types.length > 0;
    }

    public get types(): ApplicationWebhookEventType[] {
        return WEBHOOK_EVENT_TYPES.filter(([name]) => this.listenerCount(name) > 0).map(([, type]) => type);
    }

    public deliver<Name extends WebhookEventName>(name: Name, args: WebhookEventPayloads[Name]): void {
        this.emitSafe(name, ...args);
    }

    protected override onListenerAdded(name: WebhookEventName): void {
        if (this.listenerCount(name) !== 1) return;
        for (const listener of this.newTypeListeners) listener();
    }

    // waitUntil keeps each run alive after the receiver has already answered Discord with a 204
    protected override onListenerRun(run: Promise<void>): void {
        waitUntil(run);
    }

    protected override onListenerError(error: unknown, event: string | symbol): void {
        logger().error(`listener for ${String(event)} threw`, error);
    }
}
