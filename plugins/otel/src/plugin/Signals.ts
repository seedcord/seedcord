import { context, diag, DiagLogLevel, logs, metrics, trace } from '@opentelemetry/api';
import { parseKeyPairsIntoRecord } from '@opentelemetry/core';
import { OTLPLogExporter } from '@opentelemetry/exporter-logs-otlp-http';
import { OTLPMetricExporter } from '@opentelemetry/exporter-metrics-otlp-http';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { defaultResource, resourceFromAttributes } from '@opentelemetry/resources';
import { BatchLogRecordProcessor, LoggerProvider } from '@opentelemetry/sdk-logs';
import { ConsoleMetricExporter, MeterProvider } from '@opentelemetry/sdk-metrics';
import { BatchSpanProcessor, ConsoleSpanExporter, TracerProvider } from '@opentelemetry/sdk-trace';
import { ATTR_SERVICE_NAME } from '@opentelemetry/semantic-conventions';
import { SeedcordErrorCode } from '@seedcord/errors';
import { SeedcordError, SeedcordTypeError } from '@seedcord/errors/internal';
import { keepDefined } from '@seedcord/utils';
import { toBaseUrl, webUrl } from '@seedcord/utils/internal/http';
import { Converters, Envapter } from 'envapt';
import { once } from 'es-toolkit/function/once';
import { mapValues } from 'es-toolkit/object/mapValues';

import { ATTR } from '#src/plugin/names';
import { isOn } from '#src/plugin/OtelOptions';

import type { ProviderOptions, Switch } from '#src/plugin/OtelOptions';
import type {
    ContextManager,
    DiagLogger,
    LoggerProvider as ApiLoggerProvider,
    MeterProvider as ApiMeterProvider,
    TracerProvider as ApiTracerProvider
} from '@opentelemetry/api';
import type { Resource } from '@opentelemetry/resources';
import type { LogRecordProcessor } from '@opentelemetry/sdk-logs';
import type { IMetricReader, PushMetricExporter } from '@opentelemetry/sdk-metrics';

export interface ProviderDefaults {
    readonly metricReader: (exporter: PushMetricExporter) => IMetricReader;
    readonly exportTimeoutMs: number;
    readonly runtimeMetrics: () => Disposable;
    readonly contextManager: () => ContextManager;
}

// each signal's env var suffix and the path it adds to a base endpoint, from otel's exporter spec
const SIGNALS = {
    traces: { env: 'TRACES', path: 'v1/traces' },
    metrics: { env: 'METRICS', path: 'v1/metrics' },
    logs: { env: 'LOGS', path: 'v1/logs' }
} as const satisfies Record<Switch, { env: string; path: string }>;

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

function endpointOf(signal: Switch, endpoint: string | undefined): string | undefined {
    const own = envUrl(`OTEL_EXPORTER_OTLP_${SIGNALS[signal].env}_ENDPOINT`);
    if (own !== undefined) return own;
    const base = endpoint ?? envUrl('OTEL_EXPORTER_OTLP_ENDPOINT');
    return base === undefined ? undefined : new URL(SIGNALS[signal].path, toBaseUrl(base)).href;
}

type ExporterConfig = Pick<
    NonNullable<ConstructorParameters<typeof OTLPTraceExporter>[0]>,
    'url' | 'headers' | 'timeoutMillis'
>;

function exporterConfig(signal: Switch, endpoint: string | undefined, defaultTimeoutMs: number): ExporterConfig | null {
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

function logProcessors(
    own: LogRecordProcessor[] | undefined,
    config: ExporterConfig | null
): (() => LogRecordProcessor[]) | undefined {
    if (own !== undefined) return () => own;
    // don't print the records because OtelLogSink would read each one
    // from the console and end up recording it again
    if (config === null) return undefined;
    return () => [new BatchLogRecordProcessor({ exporter: new OTLPLogExporter(config) })];
}

// covers stopping the providers. the exporter's timeout already covers its own export
const SHUTDOWN_MARGIN_MS = 1000;

// uses the longest timeout because shutdown flushes every signal at once
export function shutdownTimeoutMs(options: ProviderOptions, defaultTimeoutMs: number): number {
    const timeouts = mapValues(SIGNALS, ({ env }, signal) =>
        isOn(options, signal) ? envTimeoutMs(env, defaultTimeoutMs) : 0
    );
    return Math.max(...Object.values(timeouts)) + SHUTDOWN_MARGIN_MS;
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

interface Started {
    readonly signal: Switch;
    readonly provider: { forceFlush(): Promise<void>; shutdown(): Promise<void> };
}

const RUNTIME_SLOT = Symbol.for('@seedcord/plugin-otel:runtime-metrics');

// the bot's SDK registers its provider once per process. otherwise each seedcord dev restart would add another set of runtime metrics
function startRuntimeMetricsOnce(start: () => Disposable): void {
    if (Reflect.has(globalThis, RUNTIME_SLOT)) return;
    Reflect.set(globalThis, RUNTIME_SLOT, start());
}

interface Global<Api> {
    readonly signal: Switch;
    readonly register: (provider: Api) => boolean;
    // the plugin registers this in place of its provider and builds the provider only once register succeeds
    readonly forward: (sdk: () => Api) => Api;
    readonly unregister: () => void;
}

const GLOBALS = {
    traces: {
        signal: 'traces',
        register: (provider: ApiTracerProvider) => trace.setGlobalTracerProvider(provider),
        forward: (sdk) => ({ getTracer: (...args) => sdk().getTracer(...args) }),
        unregister: () => trace.disable()
    } satisfies Global<ApiTracerProvider>,
    metrics: {
        signal: 'metrics',
        register: (provider: ApiMeterProvider) => metrics.setGlobalMeterProvider(provider),
        forward: (sdk) => ({ getMeter: (...args) => sdk().getMeter(...args) }),
        unregister: () => metrics.disable()
    } satisfies Global<ApiMeterProvider>,
    logs: {
        signal: 'logs',
        register: (provider: ApiLoggerProvider) => logs.setGlobalLoggerProvider(provider),
        forward: (sdk) => ({ getLogger: (...args) => sdk().getLogger(...args) }),
        unregister: () => logs.disable()
    } satisfies Global<ApiLoggerProvider>
};

export class Signals implements AsyncDisposable {
    private ownsDiag = false;

    private constructor(
        public readonly on: Readonly<Record<Switch, boolean>>,
        private readonly owned: AsyncDisposableStack,
        private readonly started: readonly Started[]
    ) {}

    public static async start(options: ProviderOptions, defaults: ProviderDefaults): Promise<Signals> {
        const { endpoint, sdkConfig } = options;
        const on = mapValues(SIGNALS, (_, signal) => isOn(options, signal));
        // merge() keeps the bot's value for a key that both set
        const resource = envResource().merge(sdkConfig?.resource ?? null);
        // read before registering anything. a bad address then throws while every global is still empty
        const exporters = mapValues(on, (enabled, signal) =>
            enabled ? exporterConfig(signal, endpoint, defaults.exportTimeoutMs) : null
        );

        // a throw below undoes every global registered before it
        await using owned = new AsyncDisposableStack();
        const started: Started[] = [];
        // runs after every unregister step. a span that starts during the flush would reach a stopping provider
        owned.defer(() => shutDown(started));
        // register fails when Sentry or the bot's own SDK set the global first. the plugin then uses their provider
        const startProvider = <Api, Sdk extends Api & Started['provider']>(
            global: Global<Api>,
            build: () => Sdk
        ): Sdk | undefined => {
            if (!on[global.signal]) return undefined;
            const sdk = once(build);
            if (!global.register(global.forward(sdk))) return undefined;
            // before build(). otherwise a build that throws leaves the forwarder registered
            owned.defer(global.unregister);
            const provider = sdk();
            started.push({ signal: global.signal, provider });
            return provider;
        };

        // only builds the default processor when sdkConfig doesn't pass one. otherwise nothing shuts down the unused one
        startProvider(
            GLOBALS.traces,
            () =>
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
                })
        );
        const meter = startProvider(
            GLOBALS.metrics,
            () =>
                new MeterProvider({
                    resource,
                    ...sdkConfig?.metrics,
                    readers: sdkConfig?.metrics?.readers ?? [
                        defaults.metricReader(
                            exporters.metrics ? new OTLPMetricExporter(exporters.metrics) : new ConsoleMetricExporter()
                        )
                    ]
                })
        );
        // disable() leaves the callbacks on the provider. that's why the plugin disables its own set when it stops.
        // the bot's own provider gets one set for the whole process
        if (meter !== undefined) owned.use(defaults.runtimeMetrics());
        else if (on.metrics) startRuntimeMetricsOnce(defaults.runtimeMetrics);
        const processors = logProcessors(sdkConfig?.logs?.processors, exporters.logs);
        if (processors !== undefined) {
            startProvider(
                GLOBALS.logs,
                () => new LoggerProvider({ resource, ...sdkConfig?.logs, processors: processors() })
            );
        }

        if (on.traces) {
            const manager = defaults.contextManager();
            if (context.setGlobalContextManager(manager)) owned.defer(() => context.disable());
            // the bot registered its own context manager first. node's legacy storage
            // frees the plugin's manager only after disable()
            else manager.disable();
        }
        return new Signals(on, owned.move(), started);
    }

    // only when this plugin started a provider. otherwise the bot's own SDK keeps its diag logger
    public reportTo(logger: DiagLogger): void {
        if (this.started.length === 0) return;
        // set after registering. otherwise otel logs a duplicate registration error when the plugin reuses a provider.
        // without suppressOverrideMessage, otel warns about the override on each seedcord dev restart
        diag.setLogger(logger, { logLevel: DiagLogLevel.INFO, suppressOverrideMessage: true });
        this.ownsDiag = true;
    }

    // never rejects. otherwise afterRequestWork would report the rejection as an unknownException
    public async flush(): Promise<void> {
        const flushed = await Promise.allSettled(this.started.map(({ provider }) => provider.forceFlush()));
        for (const result of flushed) {
            if (result.status === 'rejected') diag.error('export failed', result.reason);
        }
    }

    // stops only the providers this started. Sentry's or the bot's keep running
    public async [Symbol.asyncDispose](): Promise<void> {
        try {
            await this.owned.disposeAsync();
        } finally {
            if (this.ownsDiag) diag.disable();
        }
    }
}

// the exporter's own error, like ECONNREFUSED, doesn't say which plugin or signal it came from
async function shutDown(started: readonly Started[]): Promise<void> {
    const stopped = await Promise.allSettled(started.map(({ provider }) => provider.shutdown()));
    const failed = started.flatMap(({ signal }, index) => {
        const result = stopped[index];
        return result?.status === 'rejected' ? [{ signal, reason: result.reason as unknown }] : [];
    });
    const [first] = failed;
    if (first === undefined) return;
    const signals = failed.map(({ signal }) => signal).join(', ');
    throw new SeedcordError(SeedcordErrorCode.PluginDisconnectFailed, [`OpenTelemetry ${signals}`], {
        cause: first.reason
    });
}
