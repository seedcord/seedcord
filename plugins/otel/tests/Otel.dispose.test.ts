import http from 'node:http';

import { trace } from '@opentelemetry/api';
import { SeedcordTypeError } from '@seedcord/errors/internal';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { boot, captureLogs, resetOtel } from '#tests/utils/host';

import type { Context } from '@opentelemetry/api';
import type { ReadableSpan, Span, SpanProcessor } from '@opentelemetry/sdk-trace';

beforeEach(resetOtel);
afterEach(resetOtel);

// the plugin gives up on a flush after 5s; the test advances past that
const GIVE_UP_MS = 6000;

/** A processor that accepts spans but never settles a flush, like an exporter against a dead collector. */
class HungSpanProcessor implements SpanProcessor {
    public onStart(_span: Span, _parentContext: Context): void {}

    public onEnd(_span: ReadableSpan): void {}

    public forceFlush(): Promise<void> {
        return new Promise(() => undefined);
    }

    public shutdown(): Promise<void> {
        return new Promise(() => undefined);
    }
}

interface Collector {
    requests: { path: string; body: unknown }[];
    url: string;
    close(): Promise<void>;
}

/** The one request the test expects, with a fail-fast read when it never arrived. */
function soleRequest(collector: Collector): { path: string; body: unknown } {
    const [request] = collector.requests;
    if (request === undefined) throw new Error('the collector received no request');
    return request;
}

// a real OTLP receiver on an ephemeral port. the test checks what leaves the process
async function startCollector(): Promise<Collector> {
    const requests: { path: string; body: unknown }[] = [];
    const server = http.createServer((request, response) => {
        let raw = '';
        request.setEncoding('utf8');
        request.on('data', (chunk) => {
            raw += chunk;
        });
        request.on('end', () => {
            requests.push({ path: request.url ?? '/', body: JSON.parse(raw) });
            response.writeHead(200);
            response.end();
        });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    if (address === null || typeof address === 'string') throw new Error('no ephemeral port');

    return {
        requests,
        url: `http://127.0.0.1:${address.port}`,
        close: () => new Promise((resolve) => server.close(() => resolve()))
    };
}

describe('Otel dispose', () => {
    it('finishes when a flush never settles, and logs a warning', async () => {
        vi.useFakeTimers();
        using captured = captureLogs();
        try {
            await using booted = boot({ sdkConfig: { trace: { spanProcessors: [new HungSpanProcessor()] } } });

            const disposing = booted.otel.dispose();
            await vi.advanceTimersByTimeAsync(GIVE_UP_MS);
            await disposing;

            expect(captured.at('warn').join('\n')).toContain('flush');
        } finally {
            vi.useRealTimers();
        }
    });

    it('exports the spans it collected to the endpoint on dispose', async () => {
        const collector = await startCollector();
        try {
            await using booted = boot({ endpoint: collector.url });

            trace.getTracer('probe').startSpan('probe.span').end();
            await booted.otel.dispose();

            const request = soleRequest(collector);
            expect(request.path).toBe('/v1/traces');
            expect((request.body as { resourceSpans: unknown[] }).resourceSpans.length).toBe(1);
        } finally {
            await collector.close();
        }
    });

    it('exports over OTLP when the endpoint comes from the environment', async () => {
        const collector = await startCollector();
        try {
            process.env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT = collector.url;
            await using booted = boot();

            trace.getTracer('probe').startSpan('probe.span').end();
            await booted.otel.dispose();

            const request = soleRequest(collector);
            // a signal-specific env var keeps the url exactly as given
            expect(request.path).toBe(new URL(collector.url).pathname);
            expect((request.body as { resourceSpans: unknown[] }).resourceSpans.length).toBe(1);
        } finally {
            await collector.close();
        }
    });

    it('rejects an endpoint that is not a URL', () => {
        expect(() => boot({ endpoint: 'not a url' })).toThrow(SeedcordTypeError);
    });

    it('rejects an endpoint that is not http or https', () => {
        expect(() => boot({ endpoint: 'ftp://collector:4318' })).toThrow(SeedcordTypeError);
    });
});
