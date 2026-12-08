import type { WebhookEventName, WebhookEventPayloads } from './WebhookEvents';
import type { Promisable } from 'type-fest';

type Listener<Name extends WebhookEventName> = (args: WebhookEventPayloads[Name]) => Promisable<void>;

// the receiver emits events here. Each transport's event dispatcher listens here
export class WebhookEventSource {
    private readonly listeners = new Map<WebhookEventName, Listener<WebhookEventName>[]>();

    public listen<Name extends WebhookEventName>(name: Name, listener: Listener<Name>): void {
        // safe because emit() only passes a listener the args of the event it was stored under
        const stored = listener as Listener<WebhookEventName>;
        const forName = this.listeners.get(name);
        if (forName) forName.push(stored);
        else this.listeners.set(name, [stored]);
    }

    // gateway reads the public key and builds a receiver only for a bot with webhook handlers
    public get hasListeners(): boolean {
        return this.listeners.size > 0;
    }

    // the listeners have to start inside the request. The caller passes the promise to waitUntil
    public emit<Name extends WebhookEventName>(name: Name, args: WebhookEventPayloads[Name]): Promise<void> {
        const runs = (this.listeners.get(name) ?? []).map(async (listener) => listener(args));
        return Promise.all(runs).then(() => undefined);
    }
}
