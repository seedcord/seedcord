import { context, diag, DiagLogLevel, logs, metrics, trace } from '@opentelemetry/api';
import { AsyncLocalStorageContextManager } from '@opentelemetry/context-async-hooks';
import { parseKeyPairsIntoRecord } from '@opentelemetry/core';
import { OTLPLogExporter } from '@opentelemetry/exporter-logs-otlp-http';
import { OTLPMetricExporter } from '@opentelemetry/exporter-metrics-otlp-http';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { defaultResource, resourceFromAttributes } from '@opentelemetry/resources';
import { BatchLogRecordProcessor, ConsoleLogRecordExporter, LoggerProvider } from '@opentelemetry/sdk-logs';
import { ConsoleMetricExporter, MeterProvider } from '@opentelemetry/sdk-metrics';
import { BatchSpanProcessor, ConsoleSpanExporter, TracerProvider } from '@opentelemetry/sdk-trace';
import { ATTR_SERVICE_NAME } from '@opentelemetry/semantic-conventions';
import { SeedcordErrorCode } from '@seedcord/errors';
import { SeedcordTypeError } from '@seedcord/errors/internal';
import { keepDefined } from '@seedcord/utils';
import { toBaseUrl, webUrl } from '@seedcord/utils/internal/http';
import { Converters, Envapter } from 'envapt';
import { mapValues } from 'es-toolkit';

import { ATTR } from '#src/plugin/names';
import { isOn } from '#src/plugin/OtelOptions';

import type { OtelSdkConfig, ProviderOptions } from '#src/plugin/OtelOptions';
import type { DiagLogger } from '@opentelemetry/api';
import type { Resource } from '@opentelemetry/resources';
import type { IMetricReader, PushMetricExporter } from '@opentelemetry/sdk-metrics';
import type { ExcludeStrict } from 'type-fest';

type Signal = ExcludeStrict<keyof OtelSdkConfig, 'resource'>;

export interface ProviderDefaults {
    readonly metricReader: (exporter: PushMetricExporter) => IMetricReader;
    readonly exportTimeoutMs: number;
    readonly runtimeMetrics: () => Disposable;
}

// each signal's env var suffix and the path it adds to a base endpoint, from otel's exporter spec
const SIGNALS = {
    traces: { env: 'TRACES', path: 'v1/traces' },
    metrics: { env: 'METRICS', path: 'v1/metrics' },
    logs: { env: 'LOGS', path: 'v1/logs' }
} as const satisfies Record<Signal, { env: string; path: string }>;

function envUrl(name: string): string | undefined {
    const value = Envapter.get(name);
    if (value !== undefined && webUrl(value) === undefined) {
        throw new SeedcordTypeError(SeedcordErrorCode.ConfigInvalidEnv, [
            name,
            'an http or https URL, like http://localhost:4318'
        ]);
    }
    return value;
}

function endpointOf(signal: Signal, endpoint: string | undefined): string | undefined {
    const own = envUrl(`OTEL_EXPORTER_OTLP_${SIGNALS[signal].env}_ENDPOINT`);
    if (own !== undefined) return own;
    const base = endpoint ?? envUrl('OTEL_EXPORTER_OTLP_ENDPOINT');
    return base === undefined ? undefined : new URL(SIGNALS[signal].path, toBaseUrl(base)).href;
}

type ExporterConfig = Pick<
    NonNullable<ConstructorParameters<typeof OTLPTraceExporter>[0]>,
    'url' | 'headers' | 'timeoutMillis'
>;

function exporterConfig(signal: Signal, endpoint: string | undefined, defaultTimeoutMs: number): ExporterConfig | null {
    const url = endpointOf(signal, endpoint);
    if (url === undefined) return null;
    const { env } = SIGNALS[signal];
    const headers = {
        ...parseKeyPairsIntoRecord(Envapter.get('OTEL_EXPORTER_OTLP_HEADERS')),
        ...parseKeyPairsIntoRecord(Envapter.get(`OTEL_EXPORTER_OTLP_${env}_HEADERS`))
    };
    return { url, headers, timeoutMillis: envTimeoutMs(env, defaultTimeoutMs) };
}

// the exporter reads its timeout only from process.env. seedcord keeps .env values out of it
function envTimeoutMs(env: string, fallback: number): number {
    const name = [`OTEL_EXPORTER_OTLP_${env}_TIMEOUT`, 'OTEL_EXPORTER_OTLP_TIMEOUT'].find((key) => Envapter.has(key));
    if (name === undefined) return fallback;
    const ms = Envapter.getAs(name, Converters.Integer);
    if (ms === undefined || ms < 0) {
        throw new SeedcordTypeError(SeedcordErrorCode.ConfigInvalidEnv, [name, 'a whole number of ms, like 10000']);
    }
    return ms;
}

// otel's env detector only runs on node. workerd bots need these values too
function envResource(): Resource {
    // each process or Workers isolate counts from zero. without its own id, a backend merges their counters
    return defaultResource().merge(
        resourceFromAttributes({
            [ATTR.serviceInstanceId]: crypto.randomUUID(),
            ...parseKeyPairsIntoRecord(Envapter.get('OTEL_RESOURCE_ATTRIBUTES')),
            ...keepDefined({ [ATTR_SERVICE_NAME]: Envapter.get('OTEL_SERVICE_NAME') })
        })
    );
}

interface Owned {
    readonly tracer: TracerProvider | undefined;
    readonly meter: MeterProvider | undefined;
    readonly runtimeMetrics: Disposable | undefined;
    readonly logger: LoggerProvider | undefined;
    readonly contextManager: boolean;
}

interface Startable<Provider> {
    readonly off: boolean;
    readonly build: () => Provider;
    readonly register: (provider: Provider) => boolean;
}

const RUNTIME_SLOT = Symbol.for('@seedcord/plugin-otel:runtime-metrics');

// the bot's SDK registers its provider once per process. starting these on each seedcord dev restart would add a set each time
function startRuntimeMetricsOnce(start: () => Disposable): void {
    if (Reflect.has(globalThis, RUNTIME_SLOT)) return;
    start();
    Reflect.set(globalThis, RUNTIME_SLOT, true);
}

// false keeps dispose from disabling a context manager that the bot registered
function registerContextManager(): boolean {
    const manager = new AsyncLocalStorageContextManager().enable();
    if (context.setGlobalContextManager(manager)) return true;
    manager.disable();
    return false;
}

// register fails when Sentry or the bot's own SDK set the global first. the plugin then uses their provider
function startProvider<Provider extends { shutdown(): Promise<void> }>(
    start: Startable<Provider>
): Provider | undefined {
    if (start.off) return undefined;
    const provider = start.build();
    if (start.register(provider)) return provider;
    void provider.shutdown();
    return undefined;
}

export class Signals implements AsyncDisposable {
    private ownsDiag = false;

    private constructor(private readonly owned: Owned) {}

    public static start(options: ProviderOptions, defaults: ProviderDefaults): Signals {
        const { endpoint, sdkConfig } = options;
        const on = mapValues(SIGNALS, (_, signal) => isOn(options, signal));
        // merge() keeps the bot's value for a key that both set
        const resource = envResource().merge(sdkConfig?.resource ?? null);
        // read before registering anything. a bad address then throws while every global is still empty
        const exporters = mapValues(on, (enabled, signal) =>
            enabled ? exporterConfig(signal, endpoint, defaults.exportTimeoutMs) : null
        );

        // builds the default processor only when sdkConfig doesn't pass one because nothing would shut down an unused one
        const tracer = startProvider({
            off: !on.traces,
            build: () =>
                new TracerProvider({
                    resource,
                    ...sdkConfig?.traces,
                    spanProcessors: sdkConfig?.traces?.spanProcessors ?? [
                        new BatchSpanProcessor({
                            exporter: exporters.traces
                                ? new OTLPTraceExporter(exporters.traces)
                                : new ConsoleSpanExporter()
                        })
                    ]
                }),
            register: (provider) => trace.setGlobalTracerProvider(provider)
        });
        const meter = startProvider({
            off: !on.metrics,
            build: () =>
                new MeterProvider({
                    resource,
                    ...sdkConfig?.metrics,
                    readers: sdkConfig?.metrics?.readers ?? [
                        defaults.metricReader(
                            exporters.metrics ? new OTLPMetricExporter(exporters.metrics) : new ConsoleMetricExporter()
                        )
                    ]
                }),
            register: (provider) => metrics.setGlobalMeterProvider(provider)
        });
        // tied to the plugin's own provider because disable() leaves the callbacks on the provider.
        // the bot's own provider gets one set for the whole process
        let runtimeMetrics: Disposable | undefined;
        if (meter !== undefined) runtimeMetrics = defaults.runtimeMetrics();
        else if (on.metrics) startRuntimeMetricsOnce(defaults.runtimeMetrics);
        const logger = startProvider({
            off: !on.logs,
            build: () =>
                new LoggerProvider({
                    resource,
                    ...sdkConfig?.logs,
                    processors: sdkConfig?.logs?.processors ?? [
                        new BatchLogRecordProcessor({
                            exporter: exporters.logs
                                ? new OTLPLogExporter(exporters.logs)
                                : new ConsoleLogRecordExporter()
                        })
                    ]
                }),
            register: (provider) => logs.setGlobalLoggerProvider(provider)
        });

        const contextManager = on.traces && registerContextManager();
        return new Signals({ tracer, meter, runtimeMetrics, logger, contextManager });
    }

    // only when this plugin started a provider. otherwise the bot's own SDK keeps its diag logger
    public reportTo(logger: DiagLogger): void {
        const { tracer, meter, logger: provider } = this.owned;
        if (tracer === undefined && meter === undefined && provider === undefined) return;
        // set after registering. otherwise otel logs a duplicate registration error when the plugin reuses a provider.
        // without suppressOverrideMessage, otel warns about the override on each seedcord dev restart
        diag.setLogger(logger, { logLevel: DiagLogLevel.INFO, suppressOverrideMessage: true });
        this.ownsDiag = true;
    }

    // doesn't reject because waitUntil would report the rejection as an unknownException
    public async flush(): Promise<void> {
        const flushed = await Promise.allSettled([
            this.owned.tracer?.forceFlush(),
            this.owned.meter?.forceFlush(),
            this.owned.logger?.forceFlush()
        ]);
        for (const result of flushed) {
            if (result.status === 'rejected') diag.error('export failed', result.reason);
        }
    }

    // stops only the providers this started. Sentry's or the bot's keep running
    public async [Symbol.asyncDispose](): Promise<void> {
        const { tracer, meter, runtimeMetrics, logger, contextManager } = this.owned;
        runtimeMetrics?.[Symbol.dispose]();
        // unregistered first because a span that starts during the flush would reach a stopping provider
        if (tracer !== undefined) trace.disable();
        if (meter !== undefined) metrics.disable();
        if (logger !== undefined) logs.disable();
        if (contextManager) context.disable();

        const stopped = await Promise.allSettled([tracer?.shutdown(), meter?.shutdown(), logger?.shutdown()]);
        if (this.ownsDiag) diag.disable();
        const failed = stopped.find((result) => result.status === 'rejected');
        if (failed !== undefined) throw failed.reason;
    }
}
