import { errorTypeOf, writeExceptionRecord } from './exceptionRecord';
import { ATTR, METRIC } from './names';

import type { BusSubscriptions } from './busBridge';
import type { Counter, Histogram, Meter, UpDownCounter } from '@opentelemetry/api';
import type { Core } from '@seedcord/gateway';

/**
 * The gateway-only bridge: event dispatches to a duration histogram and a per-handler outcome
 * counter, event fault keys to exception records and the fault counter, and the discord.js client's
 * websocket ping and status as gauges. Call {@link GatewayBridge.start} in `init()` and
 * {@link GatewayBridge.stop} in `dispose()`.
 */
export class GatewayBridge {
    readonly #bus: BusSubscriptions;
    readonly #client: Core['bot']['client'];
    readonly #meter: Meter | undefined;
    readonly #traces: boolean;

    #stopped = false;
    readonly #inFlight: UpDownCounter | undefined;
    readonly #duration: Histogram | undefined;
    readonly #handlers: Counter | undefined;
    readonly #faults: Counter | undefined;

    constructor(
        bus: BusSubscriptions,
        client: Core['bot']['client'],
        options: { readonly meter?: Meter | undefined; readonly traces: boolean }
    ) {
        this.#bus = bus;
        this.#client = client;
        this.#meter = options.meter;
        this.#traces = options.traces;

        if (this.#meter === undefined) return;
        // the same instrument name and scope as the base bridge. both feed one series
        this.#inFlight = this.#meter.createUpDownCounter(METRIC.dispatchInFlight);
        this.#duration = this.#meter.createHistogram(METRIC.eventDuration, { unit: 's' });
        this.#handlers = this.#meter.createCounter(METRIC.eventHandlers);
        this.#faults = this.#meter.createCounter(METRIC.faults);

        this.#meter.createObservableGauge(METRIC.gatewayWsPing, { unit: 'ms' }).addCallback((result) => {
            if (this.#stopped) return;
            result.observe(this.#client.ws.ping);
            for (const [id, shard] of this.#client.ws.shards) result.observe(shard.ping, { [ATTR.shard]: id });
        });
        this.#meter.createObservableGauge(METRIC.gatewayStatus).addCallback((result) => {
            if (this.#stopped) return;
            result.observe(this.#client.ws.status);
            for (const [id, shard] of this.#client.ws.shards) result.observe(shard.status, { [ATTR.shard]: id });
        });
    }

    public start(): void {
        this.#stopped = false;
        this.#bus.on('eventDispatching', this.#onDispatching);
        this.#bus.on('eventDispatched', this.#onDispatched);
        this.#bus.on('unhandledEventError', this.#onUnhandledEventError);
    }

    public stop(): void {
        // the observable callbacks check this because otel never offers a way to remove one        this.#stopped = true;
        this.#bus.off('eventDispatching', this.#onDispatching);
        this.#bus.off('eventDispatched', this.#onDispatched);
        this.#bus.off('unhandledEventError', this.#onUnhandledEventError);
    }

    // the same series the base bridge moves for interactions. a backlog of either shows once
    readonly #onDispatching = (): void => {
        this.#inFlight?.add(1);
    };

    readonly #onDispatched = (data: {
        readonly name: string;
        readonly outcome: string;
        readonly durationMs: number;
        readonly handlers: readonly { readonly handler: string; readonly outcome: string }[];
    }): void => {
        this.#inFlight?.add(-1);
        const attributes = { [ATTR.eventName]: data.name, [ATTR.outcome]: data.outcome };
        this.#duration?.record(data.durationMs / 1000, attributes);
        for (const handler of data.handlers) {
            this.#handlers?.add(1, { [ATTR.handler]: handler.handler, [ATTR.outcome]: handler.outcome });
        }
    };

    readonly #onUnhandledEventError = (data: { readonly error: Error; readonly name: string }): void => {
        const origin = `event:${data.name}`;
        if (this.#traces) {
            writeExceptionRecord(undefined, null, data.error, { [ATTR.origin]: origin });
        }
        this.#faults?.add(1, { [ATTR.errorType]: errorTypeOf(data.error), [ATTR.origin]: origin });
    };
}
