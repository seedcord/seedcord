import { createServer } from 'node:http';

import { logs, metrics, trace } from '@opentelemetry/api';
import { resourceFromAttributes } from '@opentelemetry/resources';
import { InMemoryLogRecordExporter, LoggerProvider, SimpleLogRecordProcessor } from '@opentelemetry/sdk-logs';
import {
    AggregationTemporality,
    InMemoryMetricExporter,
    MeterProvider,
    PeriodicExportingMetricReader
} from '@opentelemetry/sdk-metrics';
import { InMemorySpanExporter, SimpleSpanProcessor, TracerProvider } from '@opentelemetry/sdk-trace';
import { PublishDefault, requestScope } from '@seedcord/core/internal';
import { SeedcordErrorCode } from '@seedcord/errors';
import { HostPlugins } from '@seedcord/types/internal';
import { HttpStatus } from '@seedcord/utils/internal/http';
import { describe, expect, it, vi } from 'vite-plus/test';

import { currentPreloaded } from '#src/plugin/Preloaded';
import { attachOtel, dispatcherFor } from '#tests/utils/bot';
import { startFakeCollector } from '#tests/utils/fakeCollector';
import { startFakeDiscord } from '#tests/utils/fakeDiscord';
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
        await using running = bot.start();

        writeSignals();
        await running.stop();

        expect(new Set(pathsOf(collector))).toEqual(new Set(['/v1/traces', '/v1/metrics', '/v1/logs']));
        expect(collector.exports.every((sent) => sent.headers['x-api-key'] === 'abc')).toBe(true);
    });

    it("sends a signal to its own env var's address over the endpoint option", async () => {
        await using collector = await startFakeCollector();
        using _env = withEnv({ OTEL_EXPORTER_OTLP_TRACES_ENDPOINT: `${collector.url}/custom` });
        await using bot = await attachOtel({ options: { endpoint: collector.url } });
        await using running = bot.start();

        writeSignals();
        await running.stop();

        expect(pathsOf(collector)).toContain('/custom');
        expect(pathsOf(collector)).not.toContain('/v1/traces');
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
        const running = bot.start();

        writeSignals();

        // the 10 second default would outlast the test's timeout
        await expect(running.stop()).rejects.toThrow('Request timed out');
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
        await using running = bot.start();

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
    it('exports its spans and metrics at the end of each dispatch', async () => {
        await using collector = await startFakeCollector();
        await using bot = await attachOtel({ runtime: 'edge', options: { endpoint: collector.url } });
        await using _running = bot.start();

        await dispatcherFor(bot.host)({
            steps: [{ phase: 'handler', run: () => Promise.resolve(writeSignals()) }]
        });

        await vi.waitFor(() => {
            expect(pathsOf(collector)).toEqual(expect.arrayContaining(['/v1/traces', '/v1/metrics', '/v1/logs']));
        });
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
        await using _running = bot.start();

        await run(bot.host);

        await vi.waitFor(() => {
            expect(pathsOf(collector)).toContain('/v1/traces');
        });
    });

    it('exports an error that seedcord reports after the dispatch ended', async () => {
        await using collector = await startFakeCollector();
        await using bot = await attachOtel({ runtime: 'edge', options: { endpoint: collector.url } });
        await using _running = bot.start();

        bot.host.bus[PublishDefault]('unhandledInteractionError', { error: new Error('late'), interactionId: '1' });

        await vi.waitFor(() => {
            expect(pathsOf(collector)).toContain('/v1/logs');
        });
    });
});

describe('an edge bot with its collector down', () => {
    it("doesn't report the failed export as a fault", async () => {
        await using collector = await startFakeCollector(HttpStatus.BadRequest);
        await using bot = await attachOtel({ runtime: 'edge', options: { endpoint: collector.url } });
        await using _running = bot.start();
        const faults: unknown[] = [];
        bot.host.bus.on('unknownException', (data) => faults.push(data.error));
        const pending: Promise<unknown>[] = [];

        await requestScope.run({ waitUntil: (work) => pending.push(work) }, () =>
            dispatcherFor(bot.host)({ steps: [{ phase: 'handler', run: () => Promise.resolve(writeSignals()) }] })
        );
        await Promise.all(pending);

        expect(faults).toEqual([]);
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

describe('a provider registered before the plugin', () => {
    it('gets the plugin spans and keeps running after the plugin stops', async () => {
        await using own = ownTracer();
        const { exporter } = own;
        await using bot = await attachOtel();
        await using running = bot.start();

        await dispatcherFor(bot.host)();
        await running.stop();
        trace.getTracer('bot').startSpan('after').end();

        const spans = exporter.getFinishedSpans();
        expect(spans.map((span) => span.name)).toEqual(['handler', 'slash:ping', 'after']);
        expect(spans[0]?.parentSpanContext?.spanId).toBe(spans[1]?.spanContext().spanId);
    });

    it('gets the runtime metrics on a meter provider the bot registered', async () => {
        const reader = new PeriodicExportingMetricReader({
            exporter: new InMemoryMetricExporter(AggregationTemporality.CUMULATIVE)
        });
        const ownMeter = new MeterProvider({ readers: [reader] });
        metrics.setGlobalMeterProvider(ownMeter);
        await using _ownMeter = {
            [Symbol.asyncDispose]: async () => {
                // a later file in this worker would otherwise skip its runtime metrics
                const slot = Symbol.for('@seedcord/plugin-otel:runtime-metrics');
                // fails if the plugin renames its key because the delete below would then miss it
                expect(Reflect.has(globalThis, slot)).toBe(true);
                Reflect.deleteProperty(globalThis, slot);
                metrics.disable();
                await ownMeter.shutdown();
            }
        };

        await using bot = await attachOtel({ options: { traces: false } });
        await using _running = bot.start();

        const { resourceMetrics } = await reader.collect();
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
        await using _running = bot.start();

        bot.host.bus[PublishDefault]('unhandledInteractionError', { error: new Error('late'), interactionId: '1' });

        expect(exporter.getFinishedLogRecords()).toEqual([]);
    });

    it("doesn't write to it with traces and metrics off", async () => {
        await using own = ownTracer();
        const reader = new PeriodicExportingMetricReader({
            exporter: new InMemoryMetricExporter(AggregationTemporality.CUMULATIVE)
        });
        const ownMeter = new MeterProvider({ readers: [reader] });
        metrics.setGlobalMeterProvider(ownMeter);
        await using _ownMeter = {
            [Symbol.asyncDispose]: async () => {
                metrics.disable();
                await ownMeter.shutdown();
            }
        };
        await using bot = await attachOtel({ options: { traces: false, metrics: false } });
        await using _running = bot.start();

        await dispatcherFor(bot.host)();
        await bot.host.rest.get(`/channels/${CHANNEL}`);

        const { resourceMetrics } = await reader.collect();
        expect(own.exporter.getFinishedSpans()).toEqual([]);
        expect(resourceMetrics.scopeMetrics).toEqual([]);
    });

    it("doesn't write undici's metrics to it with only metrics off", async () => {
        const reader = new PeriodicExportingMetricReader({
            exporter: new InMemoryMetricExporter(AggregationTemporality.CUMULATIVE)
        });
        const ownMeter = new MeterProvider({ readers: [reader] });
        metrics.setGlobalMeterProvider(ownMeter);
        await using _ownMeter = {
            [Symbol.asyncDispose]: async () => {
                metrics.disable();
                await ownMeter.shutdown();
            }
        };
        await using other = await startFakeDiscord();
        await using bot = await attachOtel({ options: { metrics: false } });
        await using _running = bot.start();

        await fetch(`${other.url}/users/${CHANNEL}`);

        const { resourceMetrics } = await reader.collect();
        expect(resourceMetrics.scopeMetrics).toEqual([]);
    });
});

describe('a bad address in env', () => {
    it('throws ConfigInvalidEnv before it registers any provider', async () => {
        using _env = withEnv({ OTEL_EXPORTER_OTLP_METRICS_ENDPOINT: 'localhost:4318' });
        using _global = { [Symbol.dispose]: () => trace.disable() };
        await using bot = await attachOtel();

        expect(() => bot.start()).toThrow(expect.objectContaining({ code: SeedcordErrorCode.ConfigInvalidEnv }));
        // registering succeeds only if the plugin left the global empty
        expect(trace.setGlobalTracerProvider(new TracerProvider())).toBe(true);
    });

    it('throws ConfigInvalidEnv for a timeout that is not a whole number', async () => {
        using _env = withEnv({ OTEL_EXPORTER_OTLP_TIMEOUT: 'soon' });
        // the plugin reads the timeout only for a signal that has an endpoint
        await using bot = await attachOtel({ options: { endpoint: 'http://localhost:4318' } });

        expect(() => bot.start()).toThrow(expect.objectContaining({ code: SeedcordErrorCode.ConfigInvalidEnv }));
    });

    it("doesn't read the address of a signal that's off", async () => {
        using _env = withEnv({ OTEL_EXPORTER_OTLP_METRICS_ENDPOINT: 'localhost:4318' });
        await using bot = await attachOtel({ options: { metrics: false } });

        // throws here if the plugin read the bad address
        await using _running = bot.start();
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
        await using running = bot.start();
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
