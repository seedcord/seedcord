import { context, diag, DiagLogLevel, logs, metrics, trace } from '@opentelemetry/api';
import { AsyncLocalStorageContextManager } from '@opentelemetry/context-async-hooks';
import { OTLPLogExporter } from '@opentelemetry/exporter-logs-otlp-http';
import { OTLPMetricExporter } from '@opentelemetry/exporter-metrics-otlp-http';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { defaultResource } from '@opentelemetry/resources';
import { BatchLogRecordProcessor, ConsoleLogRecordExporter, LoggerProvider } from '@opentelemetry/sdk-logs';
import { ConsoleMetricExporter, MeterProvider, PeriodicExportingMetricReader } from '@opentelemetry/sdk-metrics';
import { BatchSpanProcessor, ConsoleSpanExporter, TracerProvider } from '@opentelemetry/sdk-trace';
import { ShutdownPhase } from '@seedcord/core';
import { Plugin } from '@seedcord/core/plugin';
import { paint } from '@seedcord/errors';

import type { OtelOptions } from './types/Otel';
import type { Resource } from '@opentelemetry/resources';
import type { LogRecordExporter } from '@opentelemetry/sdk-logs';
import type { PushMetricExporter } from '@opentelemetry/sdk-metrics';
import type { SpanExporter } from '@opentelemetry/sdk-trace';
import type { CoreBase } from '@seedcord/core';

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

function defaultTraceExporter(options: OtelOptions): SpanExporter {
    const { endpoint } = options;
    if (endpoint === undefined && !endpointEnvSet('trace')) return new ConsoleSpanExporter();
    return endpoint === undefined
        ? new OTLPTraceExporter()
        : new OTLPTraceExporter({ url: signalUrl(endpoint, SIGNALS.trace.path) });
}

function defaultMetricExporter(options: OtelOptions): PushMetricExporter {
    const { endpoint } = options;
    if (endpoint === undefined && !endpointEnvSet('metrics')) return new ConsoleMetricExporter();
    return endpoint === undefined
        ? new OTLPMetricExporter()
        : new OTLPMetricExporter({ url: signalUrl(endpoint, SIGNALS.metrics.path) });
}

function defaultLogExporter(options: OtelOptions): LogRecordExporter {
    const { endpoint } = options;
    if (endpoint === undefined && !endpointEnvSet('logs')) return new ConsoleLogRecordExporter();
    return endpoint === undefined
        ? new OTLPLogExporter()
        : new OTLPLogExporter({ url: signalUrl(endpoint, SIGNALS.logs.path) });
}

// 5s because seedcord's default dispose window is 10s and other plugins flush too
const FLUSH_GIVE_UP_MS = 5 * 1000;

interface FlushDeadline {
    readonly expires: Promise<boolean>;
    cancel(): void;
}

// the one shape every per-signal SDK config shares
interface PerSignalResource {
    readonly resource?: Resource;
}

function giveUpAfter(ms: number): FlushDeadline {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const expires = new Promise<boolean>((resolve) => {
        timer = setTimeout(() => resolve(true), ms);
    });
    return {
        expires,
        // the timer must not hold the process open after a flush that finished in time
        cancel: () => clearTimeout(timer)
    };
}

/**
 * Sends seedcord's traces, metrics, and logs to an OpenTelemetry backend, on the server runtime.
 *
 * For each signal, the plugin reuses a provider that something else already registered, like Sentry's
 * tracer provider, and starts one only where none exists. It shuts down only what it started.
 *
 * Spans and records export over OTLP when `endpoint` is set here or through otel's
 * `OTEL_EXPORTER_OTLP_*_ENDPOINT` env vars, and write to the console otherwise. Each signal can also
 * go to its own backend through `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT`, `_METRICS_ENDPOINT`, and
 * `_LOGS_ENDPOINT`.
 *
 * @example
 * ```ts
 * seedcord.attach('otel', Otel, { endpoint: 'http://localhost:4318' });
 * ```
 */
export class Otel extends Plugin<{ transport: 'any'; runtime: 'server' }> {
    public static readonly id = '@seedcord/plugin-otel';

    #ownedTracer: TracerProvider | undefined;
    #ownedMeter: MeterProvider | undefined;
    #ownedLogger: LoggerProvider | undefined;
    #ownedContextManager = false;
    readonly #options: OtelOptions;

    public constructor(host: CoreBase, options: OtelOptions = {}) {
        // Drain: handlers still running settle their spans before the plugin flushes
        super(host, { runtime: 'server', dispose: { phase: ShutdownPhase.Drain } });

        if (options.endpoint !== undefined) {
            const endpoint = URL.parse(options.endpoint);
            if (endpoint === null || (endpoint.protocol !== 'http:' && endpoint.protocol !== 'https:')) {
                this.rejectOptions(
                    `endpoint is ${paint.sky(`'${options.endpoint}'`)}. OTLP over HTTP needs an http or https URL`
                );
            }
        }

        this.#options = options;
    }

    /** Starts a provider for each signal that doesn't have one registered. */
    public override init(): void {
        const status: string[] = [];
        status.push(this.#options.traces === false ? 'traces off' : this.#startTracer());
        status.push(this.#options.metrics === false ? 'metrics off' : this.#startMeter());
        status.push(this.#startLogger());
        this.#wireDiag();
        this.logger.info(status.join(', '));
    }

    /** Flushes and stops what the plugin started, inside the shutdown window. */
    public override async dispose(): Promise<void> {
        const ownedTracer = this.#ownedTracer;
        const ownedMeter = this.#ownedMeter;
        const ownedLogger = this.#ownedLogger;
        // cleared before the flush: a second dispose then runs without waiting
        this.#ownedTracer = undefined;
        this.#ownedMeter = undefined;
        this.#ownedLogger = undefined;

        const stopping = Promise.allSettled([ownedTracer?.shutdown(), ownedMeter?.shutdown(), ownedLogger?.shutdown()]);
        const deadline = giveUpAfter(FLUSH_GIVE_UP_MS);
        const timedOut = await Promise.race([stopping.then(() => false), deadline.expires]);
        deadline.cancel();
        if (timedOut) {
            this.logger.warn('flushing did not finish within 5s, some telemetry may be lost');
        } else {
            for (const result of await stopping) {
                if (result.status === 'rejected') this.logger.warn('a provider failed to flush', result.reason);
            }
        }

        // unregister only what the plugin registered. a reused provider keeps serving the bot
        if (ownedTracer !== undefined) trace.disable();
        if (ownedMeter !== undefined) metrics.disable();
        if (ownedLogger !== undefined) logs.disable();
        if (this.#ownedContextManager) {
            context.disable();
            this.#ownedContextManager = false;
        }
        diag.disable();
    }

    // one precedence for every signal: the signal's own resource, then the shared one, then otel's default
    #resourceFor(config: PerSignalResource | undefined): Resource {
        return config?.resource ?? this.#options.sdkConfig?.resource ?? defaultResource();
    }

    #startTracer(): string {
        const config = this.#options.sdkConfig?.trace;
        const provider = new TracerProvider({
            ...config,
            resource: this.#resourceFor(config),
            spanProcessors: config?.spanProcessors ?? [
                new BatchSpanProcessor({ exporter: defaultTraceExporter(this.#options) })
            ]
        });
        if (!trace.setGlobalTracerProvider(provider)) {
            // ours never starts: another provider is registered, from Sentry or the bot's own SDK
            provider.shutdown().catch(() => undefined);
            return 'traces reusing the registered provider';
        }
        this.#ownedTracer = provider;
        // spans propagate through AsyncLocalStorage. a bot that registered its own manager keeps theirs
        this.#ownedContextManager = context.setGlobalContextManager(new AsyncLocalStorageContextManager());
        return 'traces started';
    }

    #startMeter(): string {
        const config = this.#options.sdkConfig?.metrics;
        const provider = new MeterProvider({
            ...config,
            resource: this.#resourceFor(config),
            readers: config?.readers ?? [
                new PeriodicExportingMetricReader({ exporter: defaultMetricExporter(this.#options) })
            ]
        });
        if (!metrics.setGlobalMeterProvider(provider)) {
            // ours never starts: another provider is registered
            provider.shutdown().catch(() => undefined);
            return 'metrics reusing the registered provider';
        }
        this.#ownedMeter = provider;
        return 'metrics started';
    }

    #startLogger(): string {
        const config = this.#options.sdkConfig?.logs;
        const provider = new LoggerProvider({
            ...config,
            resource: this.#resourceFor(config),
            processors: config?.processors ?? [
                new BatchLogRecordProcessor({ exporter: defaultLogExporter(this.#options) })
            ]
        });
        if (!logs.setGlobalLoggerProvider(provider)) {
            // ours never starts: another provider is registered
            provider.shutdown().catch(() => undefined);
            return 'logs reusing the registered provider';
        }
        this.#ownedLogger = provider;
        return 'logs started';
    }

    // wired after the registration attempts: a reuse then doesn't log otel's duplicate-registration error
    #wireDiag(): void {
        diag.setLogger(
            {
                verbose: () => undefined,
                debug: () => undefined,
                info: (message: string, ...args: unknown[]) => this.logger.info(message, ...args),
                warn: (message: string, ...args: unknown[]) => this.logger.warn(message, ...args),
                error: (message: string, ...args: unknown[]) => this.logger.error(message, ...args)
            },
            DiagLogLevel.INFO
        );
    }
}
