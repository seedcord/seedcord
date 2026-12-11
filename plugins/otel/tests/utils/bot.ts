import { InMemoryLogRecordExporter, SimpleLogRecordProcessor } from '@opentelemetry/sdk-logs';
import {
    AggregationTemporality,
    DataPointType,
    InMemoryMetricExporter,
    PeriodicExportingMetricReader
} from '@opentelemetry/sdk-metrics';
import { InMemorySpanExporter, SimpleSpanProcessor } from '@opentelemetry/sdk-trace';
import { PublishDefault } from '@seedcord/core/internal';

import { Otel as EdgeOtel } from '#src/edge/Otel';
import { Otel } from '#src/server/Otel';
import { startFakeDiscord } from '#tests/utils/fakeDiscord';
import { dispatcherFor, TestHost } from '#tests/utils/host';

import type { OtelOptions } from '#src/plugin/OtelOptions';
import type { DispatchSpec } from '#tests/utils/host';
import type { Attributes } from '@opentelemetry/api';
import type { ReadableLogRecord } from '@opentelemetry/sdk-logs';
import type { DataPoint, Histogram } from '@opentelemetry/sdk-metrics';
import type { ReadableSpan } from '@opentelemetry/sdk-trace';
import type { CoreBase } from '@seedcord/core';
import type { DefaultSubscriptions, DispatchContext } from '@seedcord/core/internal';

// longer than any test runs. points() flushes the reader itself
const READER_INTERVAL_MS = 60 * 60 * 1000;

export interface Bot extends AsyncDisposable {
    readonly host: TestHost;
    readonly spans: () => ReadableSpan[];
    readonly records: () => ReadableLogRecord[];
    /** Flushes the reader before it reads because the reader's interval is an hour. */
    readonly points: (name: string) => Promise<DataPoint<number | Histogram>[]>;
    readonly dispatch: (spec?: DispatchSpec) => Promise<DispatchContext>;
    readonly publish: <Key extends keyof DefaultSubscriptions>(key: Key, data: DefaultSubscriptions[Key]) => void;
}

interface BootOptions {
    readonly transport?: CoreBase['transport'];
    readonly runtime?: CoreBase['runtime'];
    readonly options?: OtelOptions;
}

interface Running extends AsyncDisposable {
    /** Disposes the plugin once. A second call, or disposing the handle after it, returns the first call's promise. */
    readonly stop: () => Promise<void>;
}

export interface Attached extends AsyncDisposable {
    readonly host: TestHost;
    /** Runs the plugin's `init()`. Hold the handle with `await using` so a failed assertion still stops it. */
    readonly start: () => Promise<Running>;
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
        const start = async (): Promise<Running> => {
            await otel.init();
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
    const running = await attached.start();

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

/** If `name` is missing, the error message has the names of the spans that the test recorded. */
export function attributesOf(spans: readonly ReadableSpan[], name: string): Attributes {
    const span = spans.find((candidate) => candidate.name === name);
    if (span === undefined) throw new Error(`no span named ${name}, only ${spans.map((s) => s.name).join(', ')}`);
    return span.attributes;
}
