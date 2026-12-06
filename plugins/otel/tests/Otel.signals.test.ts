import { logs, metrics, trace } from '@opentelemetry/api';
import { InMemoryLogRecordExporter, LoggerProvider, SimpleLogRecordProcessor } from '@opentelemetry/sdk-logs';
import {
    AggregationTemporality,
    InMemoryMetricExporter,
    MeterProvider,
    PeriodicExportingMetricReader
} from '@opentelemetry/sdk-metrics';
import { InMemorySpanExporter, SimpleSpanProcessor, TracerProvider } from '@opentelemetry/sdk-trace';
import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test';

import { CapturingSpanProcessor } from '#tests/utils/capture';
import { boot, resetOtel } from '#tests/utils/host';

beforeEach(resetOtel);
afterEach(resetOtel);

// an hour: the reader's interval never elapses in a test, and forceFlush does the collecting
const HOUR_MS = 3_600_000;

function metricNames(exporter: InMemoryMetricExporter): string[] {
    return exporter
        .getMetrics()
        .flatMap((resource) => resource.scopeMetrics)
        .flatMap((scope) => scope.metrics)
        .map((metric) => metric.descriptor.name);
}

function logBodies(exporter: InMemoryLogRecordExporter): string[] {
    return exporter.getFinishedLogRecords().map((record) => String(record.body));
}

describe('Otel metrics and logs', () => {
    it('sends counters written through the api to the provider the plugin starts', async () => {
        const exporter = new InMemoryMetricExporter(AggregationTemporality.CUMULATIVE);
        const reader = new PeriodicExportingMetricReader({ exporter, exportIntervalMillis: HOUR_MS });
        await using _booted = boot({ sdkConfig: { metrics: { readers: [reader] } } });

        metrics.getMeter('probe').createCounter('probe.count').add(1);
        await reader.forceFlush();

        expect(metricNames(exporter)).toContain('probe.count');
    });

    it('sends log records written through the api to the provider the plugin starts', async () => {
        const exporter = new InMemoryLogRecordExporter();
        await using _booted = boot({
            sdkConfig: { logs: { processors: [new SimpleLogRecordProcessor({ exporter })] } }
        });

        logs.getLogger('probe').emit({ body: 'probe message' });

        expect(logBodies(exporter)).toEqual(['probe message']);
    });

    it('turning traces off leaves metrics and logs running', async () => {
        const metricExporter = new InMemoryMetricExporter(AggregationTemporality.CUMULATIVE);
        const reader = new PeriodicExportingMetricReader({
            exporter: metricExporter,
            exportIntervalMillis: HOUR_MS
        });
        const logExporter = new InMemoryLogRecordExporter();
        await using _booted = boot({
            traces: false,
            sdkConfig: {
                metrics: { readers: [reader] },
                logs: { processors: [new SimpleLogRecordProcessor({ exporter: logExporter })] }
            }
        });

        metrics.getMeter('probe').createCounter('probe.count').add(1);
        await reader.forceFlush();
        logs.getLogger('probe').emit({ body: 'probe message' });

        expect(metricNames(metricExporter)).toContain('probe.count');
        expect(logBodies(logExporter)).toEqual(['probe message']);
    });

    it('turning metrics off leaves traces and logs running', async () => {
        const spanCapture = new CapturingSpanProcessor();
        const logExporter = new InMemoryLogRecordExporter();
        await using _booted = boot({
            metrics: false,
            sdkConfig: {
                trace: { spanProcessors: [spanCapture] },
                logs: { processors: [new SimpleLogRecordProcessor({ exporter: logExporter })] }
            }
        });

        trace.getTracer('probe').startSpan('probe.span').end();
        logs.getLogger('probe').emit({ body: 'probe message' });

        expect(spanCapture.spans.map((span) => span.name)).toEqual(['probe.span']);
        expect(logBodies(logExporter)).toEqual(['probe message']);
    });

    it('reuses a registered tracer provider and still starts its own meter and logger providers', async () => {
        // the Sentry setup: a tracer provider registered before the plugin starts, no meter or logger provider
        const stubExporter = new InMemorySpanExporter();
        trace.setGlobalTracerProvider(
            new TracerProvider({ spanProcessors: [new SimpleSpanProcessor({ exporter: stubExporter })] })
        );

        const spanCapture = new CapturingSpanProcessor();
        const metricExporter = new InMemoryMetricExporter(AggregationTemporality.CUMULATIVE);
        const reader = new PeriodicExportingMetricReader({
            exporter: metricExporter,
            exportIntervalMillis: HOUR_MS
        });
        const logExporter = new InMemoryLogRecordExporter();
        await using _booted = boot({
            sdkConfig: {
                trace: { spanProcessors: [spanCapture] },
                metrics: { readers: [reader] },
                logs: { processors: [new SimpleLogRecordProcessor({ exporter: logExporter })] }
            }
        });

        trace.getTracer('probe').startSpan('probe.span').end();
        metrics.getMeter('probe').createCounter('probe.count').add(1);
        await reader.forceFlush();
        logs.getLogger('probe').emit({ body: 'probe message' });

        expect(stubExporter.getFinishedSpans().map((span) => span.name)).toEqual(['probe.span']);
        expect(spanCapture.spans).toEqual([]);
        expect(metricNames(metricExporter)).toContain('probe.count');
        expect(logBodies(logExporter)).toEqual(['probe message']);
    });
});

describe('Otel provider reuse', () => {
    it('reuses a registered meter provider and leaves it running after dispose', async () => {
        const stubExporter = new InMemoryMetricExporter(AggregationTemporality.CUMULATIVE);
        const stubReader = new PeriodicExportingMetricReader({ exporter: stubExporter, exportIntervalMillis: HOUR_MS });
        const stub = new MeterProvider({ readers: [stubReader] });
        metrics.setGlobalMeterProvider(stub);

        const pluginExporter = new InMemoryMetricExporter(AggregationTemporality.CUMULATIVE);
        const reader = new PeriodicExportingMetricReader({ exporter: pluginExporter, exportIntervalMillis: HOUR_MS });
        await using booted = boot({ sdkConfig: { metrics: { readers: [reader] } } });

        metrics.getMeter('probe').createCounter('probe.count').add(1);
        await stubReader.forceFlush();

        // the counter went to the registered provider, whose reader the test flushes
        expect(metricNames(stubExporter)).toContain('probe.count');
        // dispose() shuts down only what the plugin started. the stub still answers
        await booted.otel.dispose();
        expect(metrics.getMeterProvider()).toBe(stub);
    });

    it('reuses a registered logger provider and leaves it running after dispose', async () => {
        const stubExporter = new InMemoryLogRecordExporter();
        const stub = new LoggerProvider({ processors: [new SimpleLogRecordProcessor({ exporter: stubExporter })] });
        logs.setGlobalLoggerProvider(stub);

        const pluginExporter = new InMemoryLogRecordExporter();
        await using booted = boot({
            sdkConfig: { logs: { processors: [new SimpleLogRecordProcessor({ exporter: pluginExporter })] } }
        });

        logs.getLogger('probe').emit({ body: 'probe message' });

        expect(logBodies(stubExporter)).toEqual(['probe message']);
        expect(logBodies(pluginExporter)).toEqual([]);
        await booted.otel.dispose();
        expect(logs.getLoggerProvider()).toBe(stub);
    });
});
