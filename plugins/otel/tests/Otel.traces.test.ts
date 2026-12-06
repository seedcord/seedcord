import { INVALID_TRACEID, trace } from '@opentelemetry/api';
import { InMemorySpanExporter, SimpleSpanProcessor, TracerProvider } from '@opentelemetry/sdk-trace';
import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test';

import { CapturingSpanProcessor } from '#tests/utils/capture';
import { boot, resetOtel } from '#tests/utils/host';

beforeEach(resetOtel);
afterEach(resetOtel);

describe('Otel traces', () => {
    it('sends spans written through the api to the provider the plugin starts', async () => {
        const capture = new CapturingSpanProcessor();
        await using _booted = boot({ sdkConfig: { trace: { spanProcessors: [capture] } } });

        trace.getTracer('probe').startSpan('probe.span').end();

        expect(capture.spans.map((span) => span.name)).toEqual(['probe.span']);
    });

    it('reuses a tracer provider that is already registered', async () => {
        // a bot's own SDK or Sentry registered this before the plugin starts
        const exporter = new InMemorySpanExporter();
        trace.setGlobalTracerProvider(new TracerProvider({ spanProcessors: [new SimpleSpanProcessor({ exporter })] }));

        const capture = new CapturingSpanProcessor();
        await using _booted = boot({ sdkConfig: { trace: { spanProcessors: [capture] } } });

        trace.getTracer('probe').startSpan('probe.span').end();

        expect(exporter.getFinishedSpans().map((span) => span.name)).toEqual(['probe.span']);
        expect(capture.spans).toEqual([]);
    });

    it('turning traces off leaves the global tracer a no-op', async () => {
        await using _booted = boot({ traces: false });

        const span = trace.getTracer('probe').startSpan('probe.span');

        expect(span.spanContext().traceId).toBe(INVALID_TRACEID);
    });
});
