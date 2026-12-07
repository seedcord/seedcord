import { errorTypeOf, writeExceptionRecord } from './exceptionRecord';
import { ATTR, METRIC } from './names';

import type { OtelUserData } from './types/Otel';
import type { Attributes, Counter, Histogram, Meter, UpDownCounter } from '@opentelemetry/api';
import type { SubscriptionData, SubscriptionKey } from '@seedcord/core';

/**
 * The slice of the bus the bridges subscribe through. A real bus satisfies it, and so does a test's
 * stand-in with the same generic signature.
 */
export interface BusSubscriptions {
    on<Key extends SubscriptionKey>(event: Key, listener: (data: SubscriptionData<Key>) => unknown): unknown;
    off<Key extends SubscriptionKey>(event: Key, listener: (data: SubscriptionData<Key>) => unknown): unknown;
}

/** A Discord snowflake holder: the fault payloads carry user and guild ids this way. */
interface WithIds {
    readonly userId?: string | null;
    readonly guildId?: string | null;
    readonly raw?: unknown;
}

/** The four attributes the ruled dispatch histograms keep. */
interface DispatchedAttributes {
    readonly routeId: string;
    readonly kind: string;
    readonly outcome: string;
    readonly fallback: boolean;
}

/**
 * Reads the framework's own bus keys and reports each as a metric or an exception record. Call
 * {@link BusBridge.start} in `init()` and {@link BusBridge.stop} in `dispose()`.
 */
export class BusBridge {
    readonly #bus: BusSubscriptions;
    readonly #meter: Meter | undefined;
    readonly #traces: boolean;
    readonly #userData: OtelUserData;

    readonly #inFlight: UpDownCounter | undefined;
    readonly #duration: Histogram | undefined;
    readonly #queued: Histogram | undefined;
    readonly #received: Counter | undefined;
    readonly #responseDuration: Histogram | undefined;
    readonly #faults: Counter | undefined;

    constructor(
        // only on and off so that a test can pass a fake with just those two
        bus: BusSubscriptions,
        options: {
            readonly meter?: Meter | undefined;
            readonly traces: boolean;
            readonly userData?: OtelUserData | undefined;
        }
    ) {
        this.#bus = bus;
        this.#meter = options.meter;
        this.#traces = options.traces;
        this.#userData = options.userData ?? {};

        if (this.#meter === undefined) return;
        this.#inFlight = this.#meter.createUpDownCounter(METRIC.dispatchInFlight);
        this.#duration = this.#meter.createHistogram(METRIC.dispatchDuration, { unit: 's' });
        this.#queued = this.#meter.createHistogram(METRIC.dispatchQueued, { unit: 's' });
        this.#received = this.#meter.createCounter(METRIC.interactionsReceived);
        this.#responseDuration = this.#meter.createHistogram(METRIC.responseDuration, { unit: 's' });
        this.#faults = this.#meter.createCounter(METRIC.faults);
    }

    public start(): void {
        this.#bus.on('interactionDispatching', this.#onDispatching);
        this.#bus.on('interactionDispatched', this.#onDispatched);
        // both transports publish this key, and each declares it in its own module merge, which a
        // plugin on core's base can't see. the bridge only counts it, and the payload never matters
        this.#bus.on('anyInteraction', this.#onAnyInteraction);
        this.#bus.on('responseAttempted', this.#onResponseAttempted);
        this.#bus.on('unknownException', this.#onUnknownException);
        this.#bus.on('handledException', this.#onHandledException);
        this.#bus.on('unhandledInteractionError', this.#onUnhandledInteractionError);
    }

    public stop(): void {
        this.#bus.off('interactionDispatching', this.#onDispatching);
        this.#bus.off('interactionDispatched', this.#onDispatched);
        this.#bus.off('anyInteraction', this.#onAnyInteraction);
        this.#bus.off('responseAttempted', this.#onResponseAttempted);
        this.#bus.off('unknownException', this.#onUnknownException);
        this.#bus.off('handledException', this.#onHandledException);
        this.#bus.off('unhandledInteractionError', this.#onUnhandledInteractionError);
    }

    // up while a dispatch runs, and the matching ...Dispatched takes it back down. the level between
    // the two shows a backlog building
    readonly #onDispatching = (): void => {
        this.#inFlight?.add(1);
    };

    readonly #onDispatched = (
        data: { readonly durationMs: number; readonly queuedMs: number } & DispatchedAttributes
    ): void => {
        this.#inFlight?.add(-1);
        const attributes = dispatchAttributes(data);
        this.#duration?.record(data.durationMs / 1000, attributes);
        // otel histograms reject negative measurements. a host clock behind Discord's loses its
        // queue time, and the README explains why the queue-time histogram is missing that dispatch
        this.#queued?.record(data.queuedMs / 1000, attributes);
    };

    readonly #onAnyInteraction = (): void => {
        this.#received?.add(1);
    };

    readonly #onResponseAttempted = (data: {
        readonly method: string;
        readonly outcome: string;
        readonly durationMs: number;
    }): void => {
        this.#responseDuration?.record(data.durationMs / 1000, {
            [ATTR.responseMethod]: data.method,
            [ATTR.outcome]: data.outcome
        });
    };

    readonly #onUnknownException = (data: {
        readonly error: Error;
        readonly dispatchId: string | null;
        readonly origin: string;
        readonly userId?: string | null;
        readonly guildId?: string | null;
    }): void => {
        this.#onFault(data.error, data.dispatchId, { [ATTR.origin]: data.origin }, data);
    };

    readonly #onHandledException = (data: {
        readonly denial: Error;
        readonly dispatchId: string;
        readonly origin: string;
        readonly source: WithIds;
    }): void => {
        this.#onFault(data.denial, data.dispatchId, { [ATTR.origin]: data.origin }, data.source);
    };

    readonly #onUnhandledInteractionError = (data: { readonly error: Error }): void => {
        this.#onFault(data.error, null, {}, {});
    };

    #onFault(caught: unknown, dispatchId: string | null, attributes: Attributes, source: WithIds): void {
        if (this.#traces) {
            writeExceptionRecord(undefined, dispatchId, caught, {
                ...attributes,
                ...this.#userDataAttributes(source)
            });
        }
        this.#faults?.add(1, { [ATTR.errorType]: errorTypeOf(caught), ...attributes });
    }

    #userDataAttributes(source: WithIds): Attributes {
        const attributes: Attributes = {};
        if (this.#userData.userIds && source.userId !== null && source.userId !== undefined) {
            attributes[ATTR.userId] = source.userId;
        }
        if (this.#userData.guildIds && source.guildId !== null && source.guildId !== undefined) {
            attributes[ATTR.guildId] = source.guildId;
        }
        const options = this.#userData.optionValues ? optionValuesOf(source.raw) : undefined;
        if (options !== undefined) Object.assign(attributes, options);
        return attributes;
    }
}

function dispatchAttributes(data: DispatchedAttributes): Attributes {
    return {
        [ATTR.route]: data.routeId,
        [ATTR.interactionKind]: data.kind,
        [ATTR.outcome]: data.outcome,
        [ATTR.fallback]: data.fallback
    };
}

// slash options ride the raw interaction a fault payload holds
function slashOptionsOf(raw: unknown): unknown[] | undefined {
    if (typeof raw !== 'object' || raw === null || !('data' in raw)) return undefined;
    const data: unknown = raw.data;
    if (typeof data !== 'object' || data === null || !('options' in data)) return undefined;
    const options: unknown = data.options;
    // the elements narrow again at the loop, since any[] is assignable to unknown[]
    return Array.isArray(options) ? options : undefined;
}

function optionEntry(option: unknown): [name: string, value: string | number | boolean] | undefined {
    if (typeof option !== 'object' || option === null) return undefined;
    if (!('name' in option) || !('value' in option)) return undefined;
    const { name, value } = option;
    if (typeof name !== 'string') return undefined;
    if (typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'boolean') return undefined;
    return [name, value];
}

function optionValuesOf(raw: unknown): Attributes | undefined {
    const options = slashOptionsOf(raw);
    if (options === undefined) return undefined;

    const values: Attributes = {};
    for (const option of options) {
        const entry = optionEntry(option);
        if (entry !== undefined) values[entry[0]] = entry[1];
    }
    return Object.keys(values).length > 0 ? values : undefined;
}
