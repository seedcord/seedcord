import { REST } from '@discordjs/rest';
import { InMemoryLogRecordExporter, SimpleLogRecordProcessor } from '@opentelemetry/sdk-logs';
import {
    AggregationTemporality,
    DataPointType,
    InMemoryMetricExporter,
    PeriodicExportingMetricReader
} from '@opentelemetry/sdk-metrics';
import { InMemorySpanExporter, SimpleSpanProcessor } from '@opentelemetry/sdk-trace';
import { DispatchContext, PublishDefault, RegisterDefaults, wrapRestCalls } from '@seedcord/core/internal';
import { PluginHost } from '@seedcord/core/plugin';
import { HostPlugins, HostReader } from '@seedcord/types/internal';

import { Otel as EdgeOtel } from '#src/edge/Otel';
import { Otel } from '#src/server/Otel';

import { startFakeDiscord } from './fakeDiscord';

import type { OtelOptions } from '#src/plugin/OtelOptions';
import type { Attributes } from '@opentelemetry/api';
import type { ReadableLogRecord } from '@opentelemetry/sdk-logs';
import type { DataPoint, Histogram } from '@opentelemetry/sdk-metrics';
import type { ReadableSpan } from '@opentelemetry/sdk-trace';
import type { CoreBase, DispatchResult } from '@seedcord/core';
import type { AnyInteractionReader, DefaultSubscriptions } from '@seedcord/core/internal';
import type { DispatchEvent } from '@seedcord/core/plugin';

type Transport = CoreBase['transport'];
type Runtime = CoreBase['runtime'];

// longer than any test runs. points() flushes the reader itself
const READER_INTERVAL_MS = 60 * 60 * 1000;

const SHARD_ID = 3;

const HANDLER_ONLY: readonly Step[] = [{ phase: 'handler' }];

const GATEWAY_CLIENT = {
    ws: { ping: 42, status: 0, shards: new Map([[SHARD_ID, { ping: 40, status: 0 }]]) }
};

class TestHost<TransportT extends Transport, RuntimeT extends Runtime> extends PluginHost<TransportT, RuntimeT> {
    // justified: nothing under test reads the config
    public readonly config = {} as CoreBase['config'];
    public readonly rest: REST;
    public readonly applicationId = 'app';
    public readonly url = new URL('https://bot.test/');
    // justified: nothing under test reads an interaction
    public readonly [HostReader] = {} as AnyInteractionReader;
    public readonly bot = { client: GATEWAY_CLIENT };

    constructor(transport: TransportT, runtime: RuntimeT, api: string) {
        PluginHost.release();
        super(transport, runtime, undefined);
        // each transport wraps its REST client the same way
        this.rest = wrapRestCalls(this, new REST({ api, retries: 0 }).setToken('test-token'));
        // each transport's subscriber loader calls this at startup
        this.bus[RegisterDefaults]();
    }
}

interface Step {
    readonly phase: Exclude<DispatchEvent['phase'], 'dispatch'>;
    readonly run?: () => Promise<void>;
}

interface DispatchSpec {
    readonly kind?: DispatchContext['kind'];
    readonly route?: string;
    readonly handler?: string;
    readonly steps?: readonly Step[];
    /** Core publishes the fault keys at this point in a dispatch. */
    readonly after?: () => void;
}

async function settled(run: () => Promise<void>): Promise<DispatchResult> {
    try {
        await run();
        return { outcome: 'handled' };
    } catch (caught) {
        return { outcome: 'failed', caught };
    }
}

export interface Bot extends AsyncDisposable {
    readonly host: TestHost<Transport, Runtime>;
    readonly spans: () => ReadableSpan[];
    readonly records: () => ReadableLogRecord[];
    /** Flushes the reader before it reads because the reader's interval is an hour. */
    readonly points: (name: string) => Promise<DataPoint<number | Histogram>[]>;
    readonly dispatch: (spec?: DispatchSpec) => Promise<DispatchContext>;
    readonly publish: <Key extends keyof DefaultSubscriptions>(key: Key, data: DefaultSubscriptions[Key]) => void;
}

interface BootOptions {
    readonly transport?: Transport;
    readonly runtime?: Runtime;
    readonly options?: OtelOptions;
}

interface Running extends AsyncDisposable {
    /** Disposes the plugin once. A second call, or disposing the handle after it, returns the first call's promise. */
    readonly stop: () => Promise<void>;
}

export interface Attached extends AsyncDisposable {
    readonly host: TestHost<Transport, Runtime>;
    /** Runs the plugin's `init()`. Hold the handle with `await using` so a failed assertion still stops it. */
    readonly start: () => Running;
}

/** The test calls `start()` itself because some tests check `attach()` before the plugin starts. */
export async function attachOtel({
    transport = 'http',
    runtime = 'server',
    options = {}
}: BootOptions = {}): Promise<Attached> {
    const discord = await startFakeDiscord();
    try {
        const host = new TestHost(transport, runtime, discord.url);
        const { otel } = host.attach('otel', runtime === 'edge' ? EdgeOtel : Otel, options);
        const start = (): Running => {
            otel.init();
            let stopped: Promise<void> | undefined;
            const stop = (): Promise<void> => (stopped ??= otel.dispose());
            return { stop, [Symbol.asyncDispose]: stop };
        };
        return {
            host,
            start,
            [Symbol.asyncDispose]: () => discord[Symbol.asyncDispose]()
        };
    } catch (caught) {
        await discord[Symbol.asyncDispose]();
        throw caught;
    }
}

/** Uses `sdkConfig` for the in-memory exporters because that's the same path a bot's own exporters take. */
export async function boot({ options = {}, ...where }: BootOptions = {}): Promise<Bot> {
    const spanExporter = new InMemorySpanExporter();
    const recordExporter = new InMemoryLogRecordExporter();
    const metricExporter = new InMemoryMetricExporter(AggregationTemporality.CUMULATIVE);
    const reader = new PeriodicExportingMetricReader({
        exporter: metricExporter,
        exportIntervalMillis: READER_INTERVAL_MS
    });

    const attached = await attachOtel({
        ...where,
        options: {
            ...options,
            sdkConfig: {
                traces: { spanProcessors: [new SimpleSpanProcessor({ exporter: spanExporter })] },
                metrics: { readers: [reader] },
                logs: { processors: [new SimpleLogRecordProcessor({ exporter: recordExporter })] },
                ...options.sdkConfig
            }
        }
    });
    const { host } = attached;
    const running = attached.start();

    return {
        host,
        spans: () => spanExporter.getFinishedSpans(),
        records: () => recordExporter.getFinishedLogRecords(),
        points: async (name) => {
            await reader.forceFlush();
            return (
                metricExporter
                    .getMetrics()
                    .at(-1)
                    ?.scopeMetrics.flatMap((scope) => scope.metrics)
                    .filter((metric) => metric.descriptor.name === name)
                    .flatMap((metric): DataPoint<number | Histogram>[] =>
                        // never reached. the plugin's histograms use explicit buckets
                        metric.dataPointType === DataPointType.EXPONENTIAL_HISTOGRAM ? [] : metric.dataPoints
                    ) ?? []
            );
        },
        dispatch: dispatcherFor(host),
        publish: (key, data) => {
            host.bus[PublishDefault](key, data);
        },
        [Symbol.asyncDispose]: async () => {
            await running.stop();
            await attached[Symbol.asyncDispose]();
        }
    };
}

/** Runs dispatches through the host's plugins the way seedcord does: once around the whole dispatch, then once around each step. */
export function dispatcherFor(host: Attached['host']): Bot['dispatch'] {
    const broken = {
        beforeWork: (caught: unknown) => ({ outcome: 'failed' as const, caught }),
        afterWork: () => undefined
    };
    const around = (event: DispatchEvent, work: () => Promise<DispatchResult>): Promise<DispatchResult> =>
        host[HostPlugins].around.dispatch(() => event, work, broken);

    return async ({ kind = 'slash', route = 'ping', handler = 'Ping', steps = HANDLER_ONLY, after } = {}) => {
        const dispatch = new DispatchContext(kind, route);
        await around({ phase: 'dispatch', handler, dispatch }, async () => {
            let result: DispatchResult = { outcome: 'handled' };
            for (const step of steps) {
                result = await around({ phase: step.phase, handler, dispatch }, () =>
                    settled(step.run ?? (() => Promise.resolve()))
                );
                if (result.outcome !== 'handled') break;
            }
            after?.();
            return result;
        });
        return dispatch;
    };
}

/** If `name` is missing, the error message has the names of the spans that the test recorded. */
export function attributesOf(spans: readonly ReadableSpan[], name: string): Attributes {
    const span = spans.find((candidate) => candidate.name === name);
    if (span === undefined) throw new Error(`no span named ${name}, only ${spans.map((s) => s.name).join(', ')}`);
    return span.attributes;
}
