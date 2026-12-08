import { WEBHOOK_EVENT_TYPES } from './webhookEventTypes';

import type { WebhookEventName, WebhookEventPayloads } from './WebhookEvents';
import type { ApplicationWebhookEventType } from 'discord-api-types/v10';
import type { Promisable } from 'type-fest';

type Listener<Name extends WebhookEventName> = (args: WebhookEventPayloads[Name]) => Promisable<void>;

// the receiver emits events here. Each transport's event dispatcher listens here
export class WebhookEventSource {
    private readonly listeners = new Map<WebhookEventName, Listener<WebhookEventName>[]>();
    private readonly growListeners: (() => void)[] = [];

    public listen<Name extends WebhookEventName>(name: Name, listener: Listener<Name>): void {
        // safe because emit() only passes a listener the args of the event it was stored under
        const stored = listener as Listener<WebhookEventName>;
        const forName = this.listeners.get(name);
        if (forName) {
            forName.push(stored);
            return;
        }
        this.listeners.set(name, [stored]);
        for (const onGrow of this.growListeners) onGrow();
    }

    // runs each time an event type gets its first listener
    public onGrow(listener: () => void): void {
        this.growListeners.push(listener);
    }

    // gateway reads the public key and builds a receiver only for a bot with webhook handlers
    public get hasListeners(): boolean {
        return this.listeners.size > 0;
    }

    public get types(): ApplicationWebhookEventType[] {
        return WEBHOOK_EVENT_TYPES.filter(([name]) => this.listeners.has(name)).map(([, type]) => type);
    }

    // the listeners have to start inside the request. The caller passes the promise to waitUntil
    public emit<Name extends WebhookEventName>(name: Name, args: WebhookEventPayloads[Name]): Promise<void> {
        const runs = (this.listeners.get(name) ?? []).map(async (listener) => listener(args));
        return Promise.all(runs).then(() => undefined);
    }
}
