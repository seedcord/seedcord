import { SeedcordErrorCode, paint } from '@seedcord/errors';
import { SeedcordError } from '@seedcord/errors/internal';
import { Logger } from '@seedcord/logger';

import { OnceTracker } from '#src/dispatch/OnceTracker';
import { SubscribeMetadataKey } from '#src/metadataKeys';
import { waitUntil } from '#src/requestScope';
import { RequestScopedEmitter } from '#src/RequestScopedEmitter';
import { forwardRateLimits } from '#src/rest/forwardRateLimits';

import { WebhookLog } from './bases/WebhookLog';
import { WebhookSender } from './bases/WebhookSender';
import { HandledException } from './default/HandledException';
import { UnknownException } from './default/UnknownException';
import { PublishDefault } from './publishDefault';
import { RegisterDefaults, RegisteredCount, RegisterSubscriber, UnregisterSubscriber, VerifyWebhooks } from './slots';

import type { CoreBase } from '#interfaces/CoreBase';
import type { SubscribeMetadataEntry } from './decorators/Subscribe';
import type { Subscriber } from './Subscriber';
import type {
    AllSubscriptions,
    DefaultSubscriptions,
    PublishableKey,
    SubscriptionKey,
    SubscriptionTuples
} from './types/Subscriptions';
import type { WaitForOptions } from '@seedcord/event-emitter';
import type { EventFrequency, TypedConstructor } from '@seedcord/types';
import type { Constructor } from 'type-fest';

// structural because Subscriber is invariant in its keys
/** @internal */
export type StoredSubscriberCtor = Constructor<{ execute(): Promise<void> }, never[]>;

interface SubscriberRegistration {
    readonly key: SubscriptionKey;
    readonly frequency: EventFrequency;
    readonly ctor: StoredSubscriberCtor;
}

const loggerSlot = Symbol('seedcord:bus:logger');

// unknown because emitSafe only catches a rejected promise and ignores any other value
type BusListener<KeyOfSubscribers extends SubscriptionKey> = (...args: SubscriptionTuples[KeyOfSubscribers]) => unknown;

/**
 * Registers and dispatches subscribers. Subscribers run on a programmatic or framework publish.
 * Accessed via `core.bus`. Do not construct it directly.
 */
export class Bus {
    readonly #logger = new Logger('Subscribers', { channel: 'subscribers' });

    /** @internal */
    readonly [loggerSlot]: Logger = this.#logger;

    readonly #listeners = new RequestScopedEmitter<SubscriptionTuples>(this.#logger);

    readonly #subscribersMap = new Map<SubscriptionKey, SubscriberRegistration[]>();
    readonly #onceRuns = new OnceTracker();
    // url -> each env key or @WebhookUrl function that returned it
    readonly #webhookProbes = new Map<string, string[]>();

    constructor(protected core: CoreBase) {}

    /** @internal keep this inside start(). a bad webhook url thrown outside it never resets the singleton guard */
    public [RegisterDefaults](): void {
        for (const ctor of [UnknownException, HandledException]) this[RegisterSubscriber](ctor);
        forwardRateLimits(this.core.rest, this);
    }

    /** @internal */
    public [RegisterSubscriber](ctor: StoredSubscriberCtor): void {
        if (!this.#probeWebhook(ctor)) return;

        for (const registration of registrationsFor(ctor)) {
            let registrations = this.#subscribersMap.get(registration.key);
            if (!registrations) {
                registrations = [];
                this.#subscribersMap.set(registration.key, registrations);
            }
            registrations.push(registration);
        }
    }

    /** @internal */
    public [UnregisterSubscriber](ctor: StoredSubscriberCtor): void {
        for (const registrations of this.#subscribersMap.values()) {
            const index = registrations.findIndex((entry) => entry.ctor === ctor);
            if (index !== -1) registrations.splice(index, 1);
        }
    }

    /** @internal */
    public get [RegisteredCount](): number {
        return new Set(
            this.#subscribersMap
                .values()
                .flatMap((entries) => entries)
                .map((entry) => entry.ctor)
        ).size;
    }

    /** @internal registration has already skipped every reporter without a url set */
    public async [VerifyWebhooks](): Promise<void> {
        const missing: string[] = [];
        await Promise.all(
            this.#webhookProbes.entries().map(async ([url, labels]) => {
                const result = await new WebhookSender(this.core.rest, url).verify();
                if (result === 'missing') missing.push(...labels);
                else if (result === 'unreachable')
                    this.#logger.warn(
                        `could not verify webhook at ${labels.map((label) => paint.amber.bold(label)).join(', ')}`
                    );
            })
        );
        // collected first so one throw lists every missing webhook
        if (missing.length > 0) throw new SeedcordError(SeedcordErrorCode.ConfigWebhookNotFound, [missing.join(', ')]);
    }

    // true means the class registers
    #probeWebhook(ctor: StoredSubscriberCtor): boolean {
        if (!(ctor.prototype instanceof WebhookLog)) return true;

        const target = WebhookLog.targetOf(ctor);
        if (target.url === null) {
            this.#logger.warn(target.offWarning);
            return false;
        }
        const labels = this.#webhookProbes.get(target.url) ?? [];
        if (!labels.includes(target.label)) labels.push(target.label);
        this.#webhookProbes.set(target.url, labels);
        return true;
    }

    /**
     * Sends `data` to every subscriber and `on()` listener of the key because both listen to the same key.
     *
     * Subscriber handlers run asynchronously and this returns before they finish.
     * Errors thrown by a subscriber or by an `on()` listener are caught and logged, never surfaced
     * here. One throwing listener does not stop the others. Subscribers on one key run concurrently
     * and don't carry an ordering guarantee. A `'once'` subscriber is marked as executed when it starts,
     * even if it throws. It never runs twice.
     *
     * The framework's own keys are excluded. Subscribe to those and listen with `on`. The framework
     * is their only publisher.
     *
     * @param event - The subscription key to publish
     * @param data - Payload passed to each subscriber
     */
    public publish<KeyOfSubscribers extends PublishableKey>(
        event: KeyOfSubscribers,
        data: AllSubscriptions[KeyOfSubscribers]
    ): void {
        this.#dispatchKey(event, data);
    }

    /**
     * Registers a listener that runs on every publish of the key. The listener can be async. `publish`
     * catches what it throws. A Workers request and a graceful shutdown both wait until it finishes.
     */
    public on<KeyOfSubscribers extends SubscriptionKey>(
        event: KeyOfSubscribers,
        listener: BusListener<KeyOfSubscribers>
    ): this {
        this.#listeners.on(event, listener);
        return this;
    }

    /** Registers a listener that runs on the next publish of the key only. It can be async, like {@link Bus.on}. */
    public once<KeyOfSubscribers extends SubscriptionKey>(
        event: KeyOfSubscribers,
        listener: BusListener<KeyOfSubscribers>
    ): this {
        this.#listeners.once(event, listener);
        return this;
    }

    /** Removes a listener that {@link Bus.on} or {@link Bus.once} registered. */
    public off<KeyOfSubscribers extends SubscriptionKey>(
        event: KeyOfSubscribers,
        listener: BusListener<KeyOfSubscribers>
    ): this {
        this.#listeners.off(event, listener);
        return this;
    }

    /**
     * Waits for the next publish of the key and resolves with its payload tuple. With a filter, it
     * resolves on the first payload that the filter accepts.
     *
     * @throws A **WaitForError** as a rejection when the signal aborts or the timeout passes.
     */
    public waitFor<KeyOfSubscribers extends SubscriptionKey>(
        event: KeyOfSubscribers,
        options?: WaitForOptions<SubscriptionTuples[KeyOfSubscribers]>
    ): Promise<SubscriptionTuples[KeyOfSubscribers]> {
        return this.#listeners.waitFor(event, options);
    }

    /** @internal the framework's own publish path, keyed by a symbol no public entry exports */
    public [PublishDefault]<KeyOfSubscribers extends keyof DefaultSubscriptions>(
        event: KeyOfSubscribers,
        data: AllSubscriptions[KeyOfSubscribers]
    ): void {
        this.#dispatchKey(event, data);
    }

    #dispatchKey<KeyOfSubscribers extends SubscriptionKey>(
        event: KeyOfSubscribers,
        data: AllSubscriptions[KeyOfSubscribers]
    ): void {
        const registrations = this.#subscribersMap.get(event);
        if (registrations?.length) waitUntil(this.#runSubscribers(registrations, event, data));
        // justified: a generic key can't reduce SubscriptionTuples[K], but data is this event's payload by the signature
        this.#listeners.deliver(event, ...([data] as SubscriptionTuples[KeyOfSubscribers]));
    }

    async #runSubscribers<KeyOfSubscribers extends SubscriptionKey>(
        registrations: readonly SubscriberRegistration[],
        subscriberName: KeyOfSubscribers,
        data: AllSubscriptions[KeyOfSubscribers]
    ): Promise<void> {
        const pending = registrations.reduce<Promise<void>[]>((acc, entry) => {
            // claimed before awaiting so a re-entrant publish can't run it twice mid-flight
            if (!this.#onceRuns.claim(entry, subscriberName)) return acc;
            acc.push(this.#runSubscriber(entry, subscriberName, data));
            return acc;
        }, []);

        await Promise.allSettled(pending);
    }

    async #runSubscriber<KeyOfSubscribers extends SubscriptionKey>(
        entry: SubscriberRegistration,
        subscriberName: KeyOfSubscribers,
        data: AllSubscriptions[KeyOfSubscribers]
    ): Promise<void> {
        // named outside the try so the catch can say which subscriber threw
        let name = '<unresolved>';
        try {
            // data matches this ctor's payload type because the registration keyed it to its subscriptions
            const Ctor = entry.ctor as TypedConstructor<typeof Subscriber>;
            name = Ctor.name;
            await new Ctor(data, this.core, subscriberName).execute();
        } catch (err) {
            this.#logger.error(
                `Error in subscriber ${paint.mute(String(subscriberName))} handler ${paint.sky.bold(name)}:`,
                err
            );
        }
    }
}

// every caller has already checked that the Subscribe metadata is there
function registrationsFor(ctor: StoredSubscriberCtor): SubscriberRegistration[] {
    const entries = Reflect.getMetadata(SubscribeMetadataKey, ctor) as SubscribeMetadataEntry[];
    return entries.map(({ key, frequency }) => ({ key, frequency, ctor }));
}

/** @internal */
export function busLoggerOf(bus: Bus): Logger {
    return bus[loggerSlot];
}
