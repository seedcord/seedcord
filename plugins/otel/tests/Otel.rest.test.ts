import http from 'node:http';

import {
    AggregationTemporality,
    InMemoryMetricExporter,
    PeriodicExportingMetricReader
} from '@opentelemetry/sdk-metrics';
import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test';

import { discordPathTemplate, redactedAttributes } from '#src/restSpans';
import { CapturingSpanProcessor } from '#tests/utils/capture';
import { boot, resetOtel } from '#tests/utils/host';

import type { UndiciRequest } from '@opentelemetry/instrumentation-undici';
import type { ResourceMetrics } from '@opentelemetry/sdk-metrics';
import type { EventEmitter } from 'node:events';

beforeEach(resetOtel);
afterEach(resetOtel);

// an hour: the reader's interval never elapses in a test, and forceFlush does the collecting
const HOUR_MS = 3_600_000;

const TOKEN = 'a'.repeat(65);

function discordRequest(path: string): UndiciRequest {
    return { origin: 'https://discord.com', path, method: 'POST' } as unknown as UndiciRequest;
}

describe('Otel REST spans', () => {
    it('replaces ids and tokens in a Discord path with template slots', () => {
        const template = discordPathTemplate(`/interactions/1234567890123456789/${TOKEN}/callback`);

        expect(template).toBe('/interactions/{id}/{token}/callback');
    });

    it('gives a Discord request url attributes with the ids and tokens replaced', () => {
        const attributes = redactedAttributes(
            discordRequest(`/api/v10/webhooks/1234567890123456789/${TOKEN}/messages`)
        );

        expect(attributes['url.full']).toBe('https://discord.com/api/v10/webhooks/{id}/{token}/messages');
        expect(attributes['url.template']).toBe('/api/v10/webhooks/{id}/{token}/messages');
        expect(JSON.stringify(attributes)).not.toContain(TOKEN);
    });
});

interface Collector {
    requests: number;
    url: string;
    close(): Promise<void>;
}

async function startCollector(): Promise<Collector> {
    const counter = { requests: 0 };
    const server = http.createServer((_request, response) => {
        counter.requests += 1;
        response.writeHead(200);
        response.end();
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    if (address === null || typeof address === 'string') throw new Error('no ephemeral port');

    return {
        get requests(): number {
            return counter.requests;
        },
        url: `http://127.0.0.1:${address.port}`,
        close: () => new Promise((resolve) => server.close(() => resolve()))
    };
}

describe('Otel REST instrumentation', () => {
    it('nests a fetch made inside a dispatch under the dispatch span', async () => {
        const collector = await startCollector();
        try {
            const spans = new CapturingSpanProcessor();
            await using booted = boot({ sdkConfig: { trace: { spanProcessors: [spans] } } });
            // justified: core hands the hook a DispatchContext, and the plugin reads id, kind, route, routeId, fallback
            const dispatch = {
                phase: 'dispatch',
                handler: null,
                dispatch: {
                    id: 'dispatch-id',
                    kind: 'slash',
                    route: 'ban',
                    routeId: 'slash:ban',
                    fallback: false
                } as never
            };

            await booted.otel.aroundDispatch(dispatch as Parameters<typeof booted.otel.aroundDispatch>[0], async () => {
                await fetch(`${collector.url}/probe`);
                return { outcome: 'handled' as const };
            });

            const dispatchSpan = spans.spans.find((span) => span.name === 'slash:ban');
            const restSpan = spans.spans.find((span) => span.name === 'GET');
            expect(restSpan).toBeDefined();
            expect(restSpan?.parentSpanContext?.spanId).toBe(dispatchSpan?.spanContext().spanId);
            expect(collector.requests).toBeGreaterThan(0);
        } finally {
            await collector.close();
        }
    });
});

describe('Otel REST counters', () => {
    function attributesOf(metrics: ResourceMetrics[], name: string): Record<string, unknown> | undefined {
        for (const resource of metrics) {
            for (const scope of resource.scopeMetrics) {
                for (const metric of scope.metrics) {
                    if (metric.descriptor.name === name) return metric.dataPoints[0]?.attributes;
                }
            }
        }
        return undefined;
    }

    it('counts a response under its route, method, and status, and a rate limit under its route', async () => {
        const exporter = new InMemoryMetricExporter(AggregationTemporality.CUMULATIVE);
        const reader = new PeriodicExportingMetricReader({ exporter, exportIntervalMillis: HOUR_MS });
        const booted = boot({ sdkConfig: { metrics: { readers: [reader] } } });

        // the stand-in emitter is untyped here: discord.js builds these payloads itself
        const rest = booted.host.rest as unknown as EventEmitter;
        rest.emit('response', { route: '/channels/:id/messages', method: 'POST' }, { status: 200 });
        rest.emit('rateLimited', { route: '/channels/:id/messages' });
        await reader.forceFlush();

        expect(attributesOf(exporter.getMetrics(), 'seedcord.rest.requests')).toMatchObject({
            'seedcord.route': '/channels/:id/messages',
            'http.request.method': 'POST',
            'http.response.status_code': 200
        });
        expect(attributesOf(exporter.getMetrics(), 'seedcord.rest.rate_limited')).toMatchObject({
            'seedcord.route': '/channels/:id/messages'
        });
    });

    it('stops counting after dispose', async () => {
        const exporter = new InMemoryMetricExporter(AggregationTemporality.CUMULATIVE);
        const reader = new PeriodicExportingMetricReader({ exporter, exportIntervalMillis: HOUR_MS });
        const booted = boot({ sdkConfig: { metrics: { readers: [reader] } } });

        await booted.otel.dispose();
        // the stand-in emitter is untyped here: discord.js builds these payloads itself
        (booted.host.rest as unknown as EventEmitter).emit(
            'response',
            { route: '/channels/:id/messages', method: 'POST' },
            { status: 200 }
        );
        await reader.forceFlush();

        const restNames = exporter
            .getMetrics()
            .flatMap((resource) => resource.scopeMetrics)
            .flatMap((scope) => scope.metrics)
            .map((metric) => metric.descriptor.name);
        expect(restNames).not.toContain('seedcord.rest.requests');
    });
});
