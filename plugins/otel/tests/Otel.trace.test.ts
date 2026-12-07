import { SpanStatusCode } from '@opentelemetry/api';
import { InMemoryLogRecordExporter, SimpleLogRecordProcessor } from '@opentelemetry/sdk-logs';
import {
    AggregationTemporality,
    InMemoryMetricExporter,
    PeriodicExportingMetricReader
} from '@opentelemetry/sdk-metrics';
import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test';

import { getMeter, record, startSpan } from '#src/trace';
import { CapturingSpanProcessor } from '#tests/utils/capture';
import { boot, resetOtel } from '#tests/utils/host';

import type { DispatchEvent, DispatchOrigin } from '@seedcord/core';

beforeEach(resetOtel);
afterEach(resetOtel);

// an hour: the reader's interval never elapses in a test, and forceFlush does the collecting
const HOUR_MS = 3_600_000;

const ORIGIN: DispatchOrigin = {
    userId: null,
    guildId: null,
    channelId: null,
    userLocale: null,
    guildLocale: null
};

function dispatchEvent(): DispatchEvent {
    return {
        phase: 'dispatch',
        handler: 'BanCommand',
        // justified: core hands the hook a DispatchContext, and the plugin reads id, kind, route, routeId, fallback
        dispatch: {
            id: 'dispatch-id',
            kind: 'slash',
            route: 'ban',
            routeId: 'slash:ban',
            fallback: false
        } as unknown as DispatchEvent['dispatch']
    };
}

describe('Otel trace helper', () => {
    it('sets attributes on the span the handler runs in', async () => {
        const spans = new CapturingSpanProcessor();
        await using booted = boot({ sdkConfig: { trace: { spanProcessors: [spans] } } });

        await booted.otel.aroundDispatch(dispatchEvent(), async () => {
            await booted.otel.aroundDispatch(
                { phase: 'handler', handler: 'BanCommand', dispatch: dispatchEvent().dispatch },
                () => {
                    booted.otel.dispatchMembers.trace(ORIGIN).setAttributes({ 'seedcord.handler.note': 'fast path' });
                    return new Promise((resolve) => resolve({ outcome: 'handled' }));
                }
            );
            return { outcome: 'handled' };
        });

        const handler = spans.spans.find((span) => span.name === 'handler');
        expect(handler?.attributes['seedcord.handler.note']).toBe('fast path');
    });

    it('runs fn in a child span, and records the error when it throws', async () => {
        const spans = new CapturingSpanProcessor();
        const records = new InMemoryLogRecordExporter();
        await using booted = boot({
            sdkConfig: {
                trace: { spanProcessors: [spans] },
                logs: { processors: [new SimpleLogRecordProcessor({ exporter: records })] }
            }
        });

        await booted.otel.aroundDispatch(dispatchEvent(), async () => {
            await expect(
                booted.otel.dispatchMembers.trace(ORIGIN).record('db lookup', () => {
                    throw new Error('query failed');
                })
            ).rejects.toThrow('query failed');
            return { outcome: 'handled' };
        });

        const child = spans.spans.find((span) => span.name === 'db lookup');
        const dispatch = spans.spans.find((span) => span.name === 'slash:ban');
        expect(child?.parentSpanContext?.spanId).toBe(dispatch?.spanContext().spanId);
        expect(child?.status.code).toBe(SpanStatusCode.ERROR);
        expect(child?.attributes['error.type']).toBe('Error');

        const [emitted] = records.getFinishedLogRecords();
        expect(String(emitted?.body)).toBe('query failed');
        expect(emitted?.spanContext?.spanId).toBe(child?.spanContext().spanId);
        // the dispatch id rides along, and the record joins the dispatch's spans
        expect(emitted?.attributes['seedcord.dispatch.id']).toBe('dispatch-id');
    });

    it('returns what fn returns when it succeeds', async () => {
        const spans = new CapturingSpanProcessor();
        await using _booted = boot({ sdkConfig: { trace: { spanProcessors: [spans] } } });

        const result = await record('sum', () => 41);

        expect(result).toBe(41);
        expect(spans.spans.find((span) => span.name === 'sum')).toBeDefined();
    });

    it('starts spans outside a handler that begin their own trace', async () => {
        const spans = new CapturingSpanProcessor();
        await using _booted = boot({ sdkConfig: { trace: { spanProcessors: [spans] } } });

        const span = startSpan('standalone work');
        span.end();

        const captured = spans.spans.find((found) => found.name === 'standalone work');
        expect(captured).toBeDefined();
        expect(captured?.parentSpanContext).toBeUndefined();
    });

    it('exports a bot meter from getMeter through the plugin pipeline', async () => {
        const exporter = new InMemoryMetricExporter(AggregationTemporality.CUMULATIVE);
        const reader = new PeriodicExportingMetricReader({ exporter, exportIntervalMillis: HOUR_MS });
        await using _booted = boot({ sdkConfig: { metrics: { readers: [reader] } } });

        getMeter().createCounter('probe.bot.counter').add(1);
        await reader.forceFlush();

        const names = exporter
            .getMetrics()
            .flatMap((resource) => resource.scopeMetrics)
            .flatMap((scope) => scope.metrics)
            .map((metric) => metric.descriptor.name);
        expect(names).toContain('probe.bot.counter');
    });
});
