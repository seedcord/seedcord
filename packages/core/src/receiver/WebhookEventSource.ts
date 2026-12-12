import { Logger } from '@seedcord/logger';

import { RequestScopedEmitter } from '#src/RequestScopedEmitter';

import { WEBHOOK_EVENT_TYPES } from './webhookEventTypes';

import type { WebhookEventName, WebhookEventPayloads } from './WebhookEvents';
import type { ApplicationWebhookEventType } from 'discord-api-types/v10';

export class WebhookEventSource extends RequestScopedEmitter<WebhookEventPayloads> {
    private readonly newTypeListeners = new Set<() => void>();

    constructor() {
        super(new Logger('Events', { channel: 'events' }));
    }

    public onNewType(listener: () => void): void {
        this.newTypeListeners.add(listener);
    }

    public get hasListeners(): boolean {
        return this.types.length > 0;
    }

    public get types(): ApplicationWebhookEventType[] {
        return WEBHOOK_EVENT_TYPES.filter(([name]) => this.listenerCount(name) > 0).map(([, type]) => type);
    }

    protected override onListenerAdded(name: WebhookEventName): void {
        if (this.listenerCount(name) !== 1) return;
        for (const listener of this.newTypeListeners) listener();
    }
}
