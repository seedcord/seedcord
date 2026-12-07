import { context, logs, metrics, trace } from '@opentelemetry/api';
import { AsyncLocalStorageContextManager } from '@opentelemetry/context-async-hooks';
import { OTLPLogExporter } from '@opentelemetry/exporter-logs-otlp-http';
import { OTLPMetricExporter } from '@opentelemetry/exporter-metrics-otlp-http';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { defaultResource } from '@opentelemetry/resources';
import { BatchLogRecordProcessor, ConsoleLogRecordExporter, LoggerProvider } from '@opentelemetry/sdk-logs';
import { ConsoleMetricExporter, MeterProvider, PeriodicExportingMetricReader } from '@opentelemetry/sdk-metrics';
import { BatchSpanProcessor, ConsoleSpanExporter, TracerProvider } from '@opentelemetry/sdk-trace';

import type { OtelSdkConfig } from './types/Otel';
import type { Resource } from '@opentelemetry/resources';
import type { LogRecordExporter } from '@opentelemetry/sdk-logs';
import type { PushMetricExporter } from '@opentelemetry/sdk-metrics';
import type { SpanExporter } from '@opentelemetry/sdk-trace';

// each signal gets an env var suffix and a resource path in otel's exporter spec
const SIGNALS = {
    trace: { env: 'TRACES', path: 'v1/traces' },
    metrics: { env: 'METRICS', path: 'v1/metrics' },
    logs: { env: 'LOGS', path: 'v1/logs' }
} as const;

type SignalKind = keyof typeof SIGNALS;

// OTEL_EXPORTER_OTLP_ENDPOINT semantics: a base url, with the signal path appended
function signalUrl(endpoint: string, path: string): string {
    return endpoint.endsWith('/') ? `${endpoint}${path}` : `${endpoint}/${path}`;
}

// the exporters read these env vars themselves, and the plugin only checks whether one is set
function endpointEnvSet(signal: SignalKind): boolean {
    return (
        process.env.OTEL_EXPORTER_OTLP_ENDPOINT !== undefined ||
        process.env[`OTEL_EXPORTER_OTLP_${SIGNALS[signal].env}_ENDPOINT`] !== undefined
    );
}

function defaultTraceExporter(endpoint: string | undefined): SpanExporter {
    if (endpoint === undefined && !endpointEnvSet('trace')) return new ConsoleSpanExporter();
    return endpoint === undefined
        ? new OTLPTraceExporter()
        : new OTLPTraceExporter({ url: signalUrl(endpoint, SIGNALS.trace.path) });
}

function defaultMetricExporter(endpoint: string | undefined): PushMetricExporter {
    if (endpoint === undefined && !endpointEnvSet('metrics')) return new ConsoleMetricExporter();
    return endpoint === undefined
        ? new OTLPMetricExporter()
        : new OTLPMetricExporter({ url: signalUrl(endpoint, SIGNALS.metrics.path) });
}

function defaultLogExporter(endpoint: string | undefined): LogRecordExporter {
    if (endpoint === undefined && !endpointEnvSet('logs')) return new ConsoleLogRecordExporter();
    return endpoint === undefined
        ? new OTLPLogExporter()
        : new OTLPLogExporter({ url: signalUrl(endpoint, SIGNALS.logs.path) });
}

/** What a `startSignals` call started. Providers registered by another SDK sit outside the return. */
export interface OwnedSignals {
    readonly tracer: TracerProvider | undefined;
    readonly meter: MeterProvider | undefined;
    readonly logger: LoggerProvider | undefined;
    readonly contextManager: boolean;
    readonly status: { readonly trace: string; readonly metrics: string; readonly logs: string };
}

/** The options both entries take. A preload calls it with none. */
export interface StartSignalsOptions {
    readonly endpoint?: string | undefined;
    readonly sdkConfig?: OtelSdkConfig | undefined;
    readonly traces?: boolean | undefined;
    readonly metrics?: boolean | undefined;
}

interface Started<Provider> {
    readonly provider: Provider | undefined;
    readonly status: string;
}

interface SignalStart<Provider> {
    /** `traces`, `metrics`, or `logs`, for the status line. */
    readonly name: string;
    readonly off: boolean;
    readonly build: () => Provider;
    readonly register: (provider: Provider) => boolean;
}

// one shape for every signal: build, register, and keep the provider only when this call registered it
function startSignal<Provider extends { shutdown(): Promise<void> }>(start: SignalStart<Provider>): Started<Provider> {
    if (start.off) return { provider: undefined, status: `${start.name} off` };

    const provider = start.build();
    if (!start.register(provider)) {
        // ours never starts: another provider is registered, from Sentry or the bot's own SDK
        provider.shutdown().catch(() => undefined);
        return { provider: undefined, status: `${start.name} reusing the registered provider` };
    }
    return { provider, status: `${start.name} started` };
}

/**
 * Starts a provider for each signal that doesn't have one registered, with the plugin's defaults:
 * OTLP when an endpoint comes through `endpoint` or otel's env vars, the console otherwise. The
 * preload entry runs this before the bot loads, and the plugin's `init()` runs it again and reuses
 * the already-registered providers.
 */
export function startSignals(options: StartSignalsOptions = {}): OwnedSignals {
    const { endpoint, sdkConfig } = options;

    const tracer = startSignal({
        name: 'traces',
        off: options.traces === false,
        build: () => {
            const config = sdkConfig?.trace;
            return new TracerProvider({
                ...config,
                resource: resourceFor(config?.resource, sdkConfig),
                spanProcessors: config?.spanProcessors ?? [
                    new BatchSpanProcessor({ exporter: defaultTraceExporter(endpoint) })
                ]
            });
        },
        register: (provider) => {
            const registered = trace.setGlobalTracerProvider(provider);
            // spans propagate through AsyncLocalStorage. a bot with its own manager keeps theirs
            if (registered) context.setGlobalContextManager(new AsyncLocalStorageContextManager());
            return registered;
        }
    });

    const meter = startSignal({
        name: 'metrics',
        off: options.metrics === false,
        build: () => {
            const config = sdkConfig?.metrics;
            return new MeterProvider({
                ...config,
                resource: resourceFor(config?.resource, sdkConfig),
                readers: config?.readers ?? [
                    new PeriodicExportingMetricReader({ exporter: defaultMetricExporter(endpoint) })
                ]
            });
        },
        register: (provider) => metrics.setGlobalMeterProvider(provider)
    });

    const logger = startSignal({
        name: 'logs',
        off: false,
        build: () => {
            const config = sdkConfig?.logs;
            return new LoggerProvider({
                ...config,
                resource: resourceFor(config?.resource, sdkConfig),
                processors: config?.processors ?? [
                    new BatchLogRecordProcessor({ exporter: defaultLogExporter(endpoint) })
                ]
            });
        },
        register: (provider) => logs.setGlobalLoggerProvider(provider)
    });

    return {
        tracer: tracer.provider,
        meter: meter.provider,
        logger: logger.provider,
        contextManager: tracer.provider !== undefined,
        status: { trace: tracer.status, metrics: meter.status, logs: logger.status }
    };
}

// one precedence for every signal: the signal's own resource, then the shared one, then otel's default
function resourceFor(signalResource: Resource | undefined, config: OtelSdkConfig | undefined): Resource {
    return signalResource ?? config?.resource ?? defaultResource();
}
