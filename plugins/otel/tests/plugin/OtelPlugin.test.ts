import { AsyncLocalStorage } from 'node:async_hooks';
import { createServer } from 'node:http';
import { inspect, stripVTControlCharacters } from 'node:util';

import { context, logs, metrics, trace } from '@opentelemetry/api';
import { AsyncLocalStorageContextManager } from '@opentelemetry/context-async-hooks';
import { resourceFromAttributes } from '@opentelemetry/resources';
import { InMemoryLogRecordExporter, LoggerProvider, SimpleLogRecordProcessor } from '@opentelemetry/sdk-logs';
import {
    AggregationTemporality,
    InMemoryMetricExporter,
    MeterProvider,
    PeriodicExportingMetricReader
} from '@opentelemetry/sdk-metrics';
import { InMemorySpanExporter, SimpleSpanProcessor, TracerProvider } from '@opentelemetry/sdk-trace';
import { waitUntil } from '@seedcord/core';
import { PublishDefault } from '@seedcord/core/internal';
import { SeedcordErrorCode } from '@seedcord/errors';
import { Logger } from '@seedcord/logger';
import { HostPlugins } from '@seedcord/types/internal';
import { HttpStatus } from '@seedcord/utils/internal/http';
import { describe, expect, it, vi } from 'vite-plus/test';

import { OtelLogSink } from '#src/log-sink/OtelLogSink';
import { currentPreloaded } from '#src/plugin/Preloaded';
import { attachOtel } from '#tests/utils/bot';
import { startFakeCollector } from '#tests/utils/fakeCollector';
import { startFakeDiscord } from '#tests/utils/fakeDiscord';
import { dispatcherFor, edgeRequest } from '#tests/utils/host';
import { listen } from '#tests/utils/listen';
import { withEnv } from '#tests/utils/withEnv';

import type { Attached } from '#tests/utils/bot';

const CHANNEL = '123456789012345678';

// the SDK skips an export with nothing in it
function writeSignals(): void {
    trace.getTracer('bot').startSpan('lookup').end();
    metrics.getMeter('bot').createCounter('lookups').add(1);
    logs.getLogger('bot').emit({ body: 'looked up' });
}

const pathsOf = (collector: { exports: readonly { path: string }[] }): string[] =>
    collector.exports.map((sent) => sent.path);

describe('where the plugin exports', () => {
    it('sends each signal to its path under the endpoint option, with the OTLP headers from env', async () => {
        await using collector = await startFakeCollector();
        using _env = withEnv({ OTEL_EXPORTER_OTLP_HEADERS: 'x-api-key=abc' });
        await using bot = await attachOtel({ options: { endpoint: collector.url } });
        await using running = await bot.start();

        writeSignals();
        await running.stop();

        expect(new Set(pathsOf(collector))).toEqual(new Set(['/v1/traces', '/v1/metrics', '/v1/logs']));
        expect(collector.exports.every((sent) => sent.headers['x-api-key'] === 'abc')).toBe(true);
    });

    it("sends a signal to its own env var's address over the endpoint option", async () => {
        await using collector = await startFakeCollector();
        using _env = withEnv({ OTEL_EXPORTER_OTLP_TRACES_ENDPOINT: `${collector.url}/custom` });
        await using bot = await attachOtel({ options: { endpoint: collector.url } });
        await using running = await bot.start();

        writeSignals();
        await running.stop();

        expect(pathsOf(collector)).toContain('/custom');
        expect(pathsOf(collector)).not.toContain('/v1/traces');
    });

    it("prints traces and metrics without an endpoint, but not logs because seedcord's logger prints those", async () => {
        const print = vi.spyOn(console, 'dir').mockImplementation(() => undefined);
        using _print = { [Symbol.dispose]: () => print.mockRestore() };
        await using bot = await attachOtel();
        await using running = await bot.start();

        writeSignals();
        await running.stop();

        const printed = print.mock.calls.map(([record]) => inspect(record, { depth: 4 })).join('\n');
        expect(printed).toContain("name: 'lookup'");
        expect(printed).toContain("name: 'lookups'");
        expect(printed).not.toContain('looked up');
    });

    it("doesn't export any signal with OTEL_SDK_DISABLED=true", async () => {
        await using collector = await startFakeCollector();
        using _env = withEnv({ OTEL_SDK_DISABLED: 'true' });
        await using bot = await attachOtel({ options: { endpoint: collector.url } });
        await using running = await bot.start();

        await dispatcherFor(bot.host)();
        writeSignals();
        await running.stop();

        expect(collector.exports).toEqual([]);
    });

    it('gives up on a collector that never answers after OTEL_EXPORTER_OTLP_TIMEOUT', { timeout: 3000 }, async () => {
        const silent = createServer(() => undefined);
        const url = await listen(silent);
        await using _silent = {
            [Symbol.asyncDispose]: () => {
                silent.closeAllConnections();
                return silent[Symbol.asyncDispose]();
            }
        };
        using _env = withEnv({ OTEL_EXPORTER_OTLP_TIMEOUT: '100' });
        await using bot = await attachOtel({ options: { endpoint: url } });
        // disposing the handle would rethrow the rejection that the assertion expects
        const running = await bot.start();

        writeSignals();

        // the 10 second default would outlast the test's timeout
        const caught = await running.stop().catch((error: unknown) => error);

        if (!Error.isError(caught)) throw new TypeError('stop() resolved');
        expect(caught).toMatchObject({ code: SeedcordErrorCode.PluginDisconnectFailed });
        expect(String(caught.cause)).toContain('Request timed out');
    });
});

describe('the resource', () => {
    it('merges the sdkConfig resource over OTEL_SERVICE_NAME and OTEL_RESOURCE_ATTRIBUTES', async () => {
        await using collector = await startFakeCollector();
        using _env = withEnv({ OTEL_SERVICE_NAME: 'mod-bot', OTEL_RESOURCE_ATTRIBUTES: 'team=ops,region=eu' });
        await using bot = await attachOtel({
            options: {
                endpoint: collector.url,
                sdkConfig: { resource: resourceFromAttributes({ region: 'us' }) }
            }
        });
        await using running = await bot.start();

        writeSignals();
        await running.stop();

        const traces = collector.exports.find((sent) => sent.path === '/v1/traces')?.body ?? '';
        expect(traces).toContain('"stringValue":"mod-bot"');
        expect(traces).toContain('"stringValue":"ops"');
        expect(traces).toContain('"stringValue":"us"');
        expect(traces).not.toContain('"stringValue":"eu"');
        expect(traces).toContain('"key":"service.instance.id"');
    });
});

describe('an edge bot', () => {
    it("exports a request's signals before the request closes", async () => {
        await using collector = await startFakeCollector();
        await using bot = await attachOtel({ runtime: 'edge', options: { endpoint: collector.url } });
        await using _running = await bot.start();

        await edgeRequest(bot.host, writeSignals);

        expect(pathsOf(collector)).toEqual(expect.arrayContaining(['/v1/traces', '/v1/metrics', '/v1/logs']));
    });

    it('exports a REST call that finishes after the reply, in the same request', async () => {
        await using collector = await startFakeCollector();
        await using bot = await attachOtel({ runtime: 'edge', options: { endpoint: collector.url } });
        await using _running = await bot.start();

        // waitUntil keeps the call running after the handler returns, like a reply that the handler doesn't await
        await edgeRequest(bot.host, () => waitUntil(bot.host.rest.get(`/channels/${CHANNEL}`)));

        const traces = collector.exports.filter((sent) => sent.path === '/v1/traces').map((sent) => sent.body);
        expect(traces.join(',')).toContain('GET /channels/:id');
    });

    it.each([
        [
            'web request',
            (host: Attached['host']) =>
                host[HostPlugins].around.request(
                    () => ({ request: new Request('https://bot.test/status'), discord: undefined }),
                    () => Promise.resolve(new Response(null, { status: 204 }))
                )
        ],
        [
            'piece of work',
            (host: Attached['host']) =>
                host[HostPlugins].around.work(
                    () => ({ plugin: 'tasks', name: 'task', attributes: {} }),
                    () => Promise.resolve()
                )
        ]
    ])('exports its spans at the end of each %s', async (_kind, run) => {
        await using collector = await startFakeCollector();
        await using bot = await attachOtel({ runtime: 'edge', options: { endpoint: collector.url } });
        await using _running = await bot.start();

        await run(bot.host);

        await vi.waitFor(() => {
            expect(pathsOf(collector)).toContain('/v1/traces');
        });
    });

    it('exports an error that seedcord reports after the dispatch ended', async () => {
        await using collector = await startFakeCollector();
        await using bot = await attachOtel({ runtime: 'edge', options: { endpoint: collector.url } });
        await using _running = await bot.start();

        bot.host.bus[PublishDefault]('unhandledInteractionError', { error: new Error('late'), interactionId: '1' });

        await vi.waitFor(() => {
            expect(pathsOf(collector)).toContain('/v1/logs');
        });
    });
});

describe('a bot with its collector down', () => {
    it('throws an error with the signals whose last export failed when it stops', async () => {
        await using collector = await startFakeCollector(HttpStatus.BadRequest);
        await using bot = await attachOtel({ options: { endpoint: collector.url } });
        const running = await bot.start();

        writeSignals();
        const caught = await running.stop().catch((error: unknown) => error);

        // only traces fails here because the metric and log processors just log a failed export
        if (!Error.isError(caught)) throw new TypeError('stop() resolved');
        expect(caught).toMatchObject({ code: SeedcordErrorCode.PluginDisconnectFailed });
        expect(caught.cause).toBeDefined();
        expect(stripVTControlCharacters(String(caught))).toContain('the OpenTelemetry traces connection');
    });
});

describe('an edge bot with its collector down', () => {
    it("doesn't report the failed export as a fault", async () => {
        await using collector = await startFakeCollector(HttpStatus.BadRequest);
        await using bot = await attachOtel({ runtime: 'edge', options: { endpoint: collector.url } });
        await using _running = await bot.start();
        const faults: unknown[] = [];
        bot.host.bus.on('unknownException', (data) => faults.push(data.error));

        await edgeRequest(bot.host, writeSignals);

        expect(faults).toEqual([]);
    });

    it("doesn't send the failed export's error through OtelLogSink", async () => {
        await using collector = await startFakeCollector(HttpStatus.BadRequest);
        Logger.configure({ sinks: [new OtelLogSink()] });
        using _logger = { [Symbol.dispose]: () => Logger.configure({}) };
        await using bot = await attachOtel({ runtime: 'edge', options: { endpoint: collector.url } });
        await using _running = await bot.start();

        new Logger('Gates').warn('slow gate');
        await edgeRequest(bot.host);
        await edgeRequest(bot.host);

        expect(collector.exports.filter((sent) => sent.path === '/v1/logs')).toHaveLength(1);
    });
});

function ownTracer(): { readonly exporter: InMemorySpanExporter } & AsyncDisposable {
    const exporter = new InMemorySpanExporter();
    const provider = new TracerProvider({ spanProcessors: [new SimpleSpanProcessor({ exporter })] });
    trace.setGlobalTracerProvider(provider);
    return {
        exporter,
        [Symbol.asyncDispose]: async () => {
            trace.disable();
            await provider.shutdown();
        }
    };
}

function ownMeter(): { readonly reader: PeriodicExportingMetricReader } & AsyncDisposable {
    const reader = new PeriodicExportingMetricReader({
        exporter: new InMemoryMetricExporter(AggregationTemporality.CUMULATIVE)
    });
    const provider = new MeterProvider({ readers: [reader] });
    metrics.setGlobalMeterProvider(provider);
    return {
        reader,
        [Symbol.asyncDispose]: async () => {
            // the plugin starts these once per process on a meter provider it didn't start.
            // a later file in this worker would otherwise skip its runtime metrics
            const slot = Symbol.for('@seedcord/plugin-otel:runtime-metrics');
            // justified: the plugin stores the runtime instrumentation's handle in this slot
            (Reflect.get(globalThis, slot) as Disposable | undefined)?.[Symbol.dispose]();
            Reflect.deleteProperty(globalThis, slot);
            metrics.disable();
            await provider.shutdown();
        }
    };
}

describe('its context manager', () => {
    // with --no-async-context-frame, node registers an AsyncLocalStorage when it's built and frees it after disable()
    it('disables its AsyncLocalStorage when it stops', async () => {
        const disable = vi.spyOn(AsyncLocalStorage.prototype, 'disable');
        using _disable = { [Symbol.dispose]: () => disable.mockRestore() };
        await using bot = await attachOtel();

        const running = await bot.start();
        await running.stop();

        expect(disable).toHaveBeenCalledOnce();
    });

    it("disables its unused context manager when the bot's own came first", async () => {
        const own = new AsyncLocalStorageContextManager();
        context.setGlobalContextManager(own);
        using _own = { [Symbol.dispose]: () => context.disable() };
        const disable = vi.spyOn(AsyncLocalStorage.prototype, 'disable');
        using _disable = { [Symbol.dispose]: () => disable.mockRestore() };
        await using bot = await attachOtel();

        await using _running = await bot.start();

        expect(disable).toHaveBeenCalledOnce();
    });
});

describe('a provider registered before the plugin', () => {
    it('gets the plugin spans and keeps running after the plugin stops', async () => {
        await using own = ownTracer();
        const { exporter } = own;
        await using bot = await attachOtel();
        await using running = await bot.start();

        await dispatcherFor(bot.host)();
        await running.stop();
        trace.getTracer('bot').startSpan('after').end();

        const spans = exporter.getFinishedSpans();
        expect(spans.map((span) => span.name)).toEqual([
            'members',
            'middleware',
            'gates',
            'handler',
            'slash:ping',
            'after'
        ]);
        const handler = spans.find((span) => span.name === 'handler');
        const dispatch = spans.find((span) => span.name === 'slash:ping');
        expect(handler?.parentSpanContext?.spanId).toBe(dispatch?.spanContext().spanId);
    });

    it('gets the runtime metrics on a meter provider the bot registered', async () => {
        await using own = ownMeter();

        await using bot = await attachOtel({ options: { traces: false } });
        await using _running = await bot.start();

        const { resourceMetrics } = await own.reader.collect();
        const names = resourceMetrics.scopeMetrics.flatMap((scope) =>
            scope.metrics.map((metric) => metric.descriptor.name)
        );
        expect(names).toContain('nodejs.eventloop.utilization');
    });

    it("doesn't write exception records to it with logs off", async () => {
        const exporter = new InMemoryLogRecordExporter();
        const ownLogger = new LoggerProvider({ processors: [new SimpleLogRecordProcessor({ exporter })] });
        logs.setGlobalLoggerProvider(ownLogger);
        await using _ownLogger = {
            [Symbol.asyncDispose]: async () => {
                logs.disable();
                await ownLogger.shutdown();
            }
        };
        await using bot = await attachOtel({ options: { logs: false } });
        await using _running = await bot.start();

        bot.host.bus[PublishDefault]('unhandledInteractionError', { error: new Error('late'), interactionId: '1' });

        expect(exporter.getFinishedLogRecords()).toEqual([]);
    });

    it("doesn't write to it with traces and metrics off", async () => {
        await using own = ownTracer();
        await using meter = ownMeter();
        await using bot = await attachOtel({ options: { traces: false, metrics: false } });
        await using _running = await bot.start();

        await dispatcherFor(bot.host)();
        await bot.host.rest.get(`/channels/${CHANNEL}`);

        const { resourceMetrics } = await meter.reader.collect();
        expect(own.exporter.getFinishedSpans()).toEqual([]);
        expect(resourceMetrics.scopeMetrics).toEqual([]);
    });

    it("doesn't write undici's metrics to it with only metrics off", async () => {
        await using own = ownMeter();
        await using other = await startFakeDiscord();
        await using bot = await attachOtel({ options: { metrics: false } });
        await using _running = await bot.start();

        await fetch(`${other.url}/users/${CHANNEL}`);

        const { resourceMetrics } = await own.reader.collect();
        expect(resourceMetrics.scopeMetrics).toEqual([]);
    });

    it('keeps its reader running when sdkConfig passes the same reader', async () => {
        await using own = ownMeter();
        await using bot = await attachOtel({
            options: { traces: false, sdkConfig: { metrics: { readers: [own.reader] } } }
        });

        const running = await bot.start();
        await running.stop();
        metrics.getMeter('bot').createCounter('after').add(1);

        const { resourceMetrics } = await own.reader.collect();
        const names = resourceMetrics.scopeMetrics.flatMap((scope) =>
            scope.metrics.map((metric) => metric.descriptor.name)
        );
        expect(names).toContain('after');
    });
});

describe('a provider that fails to start', () => {
    it('unregisters every provider that the plugin started before it', async () => {
        const bound = new PeriodicExportingMetricReader({
            exporter: new InMemoryMetricExporter(AggregationTemporality.CUMULATIVE)
        });
        // the plugin's meter provider throws on this reader because another provider already registered it
        const other = new MeterProvider({ readers: [bound] });
        await using _other = { [Symbol.asyncDispose]: () => other.shutdown() };
        using _global = { [Symbol.dispose]: () => trace.disable() };
        await using bot = await attachOtel({ options: { sdkConfig: { metrics: { readers: [bound] } } } });

        await expect(bot.start()).rejects.toThrow();
        // registering succeeds only if the plugin left the global empty
        expect(trace.setGlobalTracerProvider(new TracerProvider())).toBe(true);
    });
});

describe('a bad address in env', () => {
    it('throws ConfigInvalidEnv before it registers any provider', async () => {
        using _env = withEnv({ OTEL_EXPORTER_OTLP_METRICS_ENDPOINT: 'localhost:4318' });
        using _global = { [Symbol.dispose]: () => trace.disable() };
        await using bot = await attachOtel();

        await expect(bot.start()).rejects.toThrow(
            expect.objectContaining({ code: SeedcordErrorCode.ConfigInvalidEnv })
        );
        // registering succeeds only if the plugin left the global empty
        expect(trace.setGlobalTracerProvider(new TracerProvider())).toBe(true);
    });

    it('throws ConfigInvalidEnv from attach() for a timeout that is not a whole number', async () => {
        using _env = withEnv({ OTEL_EXPORTER_OTLP_TIMEOUT: 'soon' });

        await expect(attachOtel()).rejects.toMatchObject({ code: SeedcordErrorCode.ConfigInvalidEnv });
    });

    it("doesn't read the address or the timeout of a signal that's off", async () => {
        using _env = withEnv({
            OTEL_EXPORTER_OTLP_METRICS_ENDPOINT: 'localhost:4318',
            OTEL_EXPORTER_OTLP_METRICS_TIMEOUT: 'soon'
        });
        await using bot = await attachOtel({ options: { metrics: false } });

        // start() rejects if the plugin read the metrics env vars above
        await using _running = await bot.start();
    });
});

describe('rejected options', () => {
    it("rejects an endpoint that isn't an http URL", async () => {
        await expect(attachOtel({ options: { endpoint: 'localhost:4318' } })).rejects.toMatchObject({
            code: SeedcordErrorCode.PluginOptionsRejected
        });
    });
});

describe('the preload entry', () => {
    it('hands its providers to the plugin, which flushes them and leaves them running', async () => {
        await using collector = await startFakeCollector();
        // the test stops the preload's providers itself because they live for the whole process
        await using _preload = {
            [Symbol.asyncDispose]: async () => {
                const preloaded = currentPreloaded();
                // fails if Preloaded.ts renames the key. otherwise the next file in this worker finds the old preload
                Reflect.deleteProperty(globalThis, Symbol.for('@seedcord/plugin-otel:preloaded'));
                expect(currentPreloaded()).toBeUndefined();
                preloaded?.undici[Symbol.dispose]();
                await preloaded?.signals[Symbol.asyncDispose]();
            }
        };
        // seedcord dev loads a fresh copy of the package for each restarted bot
        vi.resetModules();
        // the fresh copy has its own env reader. the preload doesn't see values bound on the old one
        const { withEnv: withPreloadEnv } = await import('#tests/utils/withEnv');
        using _env = withPreloadEnv({ OTEL_EXPORTER_OTLP_ENDPOINT: collector.url });
        await import('#src/preload');
        const kept = trace.getTracer('pg');

        await expect(attachOtel({ options: { endpoint: collector.url } })).rejects.toMatchObject({
            code: SeedcordErrorCode.PluginOptionsRejected
        });
        await using bot = await attachOtel();
        // like a plugin attached earlier that calls REST in its init()
        await bot.host.rest.get(`/channels/${CHANNEL}`);
        await using running = await bot.start();
        writeSignals();
        // the bot's REST client points at the fake Discord, an api other than the preload's default
        await bot.host.rest.get(`/channels/${CHANNEL}`);
        await running.stop();
        // the provider has to outlive the plugin because an instrumentation keeps the tracer it got at startup
        kept.startSpan('query after restart').end();
        await currentPreloaded()?.signals.flush();

        const traces = collector.exports.filter((sent) => sent.path === '/v1/traces').map((sent) => sent.body);
        expect(traces[0]).toContain('/channels/:id');
        expect(traces.join(',')).not.toContain(CHANNEL);
        expect(traces[1]).toContain('query after restart');
    });
});
