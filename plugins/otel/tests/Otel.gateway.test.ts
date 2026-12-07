import { metrics } from '@opentelemetry/api';
import { InMemoryLogRecordExporter, SimpleLogRecordProcessor } from '@opentelemetry/sdk-logs';
import {
    AggregationTemporality,
    InMemoryMetricExporter,
    PeriodicExportingMetricReader
} from '@opentelemetry/sdk-metrics';
import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test';

import { GatewayBridge } from '#src/gatewayBridge';
import { SCOPE } from '#src/names';
import { FakeBus } from '#tests/utils/fakeBus';
import { boot, resetOtel } from '#tests/utils/host';

import type { ResourceMetrics } from '@opentelemetry/sdk-metrics';
import type { Core } from '@seedcord/gateway';

beforeEach(resetOtel);
afterEach(resetOtel);

// an hour: the reader's interval never elapses in a test, and forceFlush does the collecting
const HOUR_MS = 3_600_000;

// a gateway bot's client with the pieces the gauges read
const client = {
    ws: { ping: 42, status: 1, shards: new Map([[0, { id: 0, status: 1, ping: 42 }]]) }
};

interface GatewayBooted extends AsyncDisposable {
    fire(key: string, data?: unknown): void;
    flush(): Promise<void>;
    metrics(): ResourceMetrics[];
    records: InMemoryLogRecordExporter;
    gateway: GatewayBridge;
}

function booted(): GatewayBooted {
    const exporter = new InMemoryMetricExporter(AggregationTemporality.CUMULATIVE);
    const reader = new PeriodicExportingMetricReader({ exporter, exportIntervalMillis: HOUR_MS });
    const records = new InMemoryLogRecordExporter();
    const bot = boot({
        sdkConfig: {
            metrics: { readers: [reader] },
            logs: { processors: [new SimpleLogRecordProcessor({ exporter: records })] }
        }
    });

    const bus = new FakeBus();
    // justified: the gauges read ws.ping, ws.status, and ws.shards, and the test reads only those
    const gateway = new GatewayBridge(bus, client as unknown as Core['bot']['client'], {
        meter: metrics.getMeter(SCOPE),
        traces: true
    });
    gateway.start();

    return {
        fire: (key, data) => bus.fire(key, data),
        flush: () => reader.forceFlush(),
        metrics: () => exporter.getMetrics(),
        records,
        gateway,
        [Symbol.asyncDispose]: () => bot.otel.dispose()
    };
}

function sumOf(metrics: ResourceMetrics[], name: string): number | undefined {
    let sum: number | undefined;
    for (const resource of metrics) {
        for (const scope of resource.scopeMetrics) {
            for (const metric of scope.metrics) {
                if (metric.descriptor.name !== name) continue;
                for (const point of metric.dataPoints) {
                    sum = (sum ?? 0) + (typeof point.value === 'number' ? point.value : (point.value.sum ?? 0));
                }
            }
        }
    }
    return sum;
}

describe('gateway bridge', () => {
    it('records event dispatch duration, per-handler outcomes, and the in-flight level', async () => {
        await using bot = booted();

        bot.fire('eventDispatching', { dispatchId: 'dispatch-id', name: 'messageCreate', args: [] });
        bot.fire('eventDispatched', {
            dispatchId: 'dispatch-id',
            name: 'messageCreate',
            outcome: 'handled',
            handlers: [
                { handler: 'Welcome', outcome: 'handled' },
                { handler: 'Log', outcome: 'failed' }
            ],
            durationMs: 2000
        });
        await bot.flush();

        expect(sumOf(bot.metrics(), 'seedcord.event.duration')).toBe(2);
        expect(sumOf(bot.metrics(), 'seedcord.event.handlers')).toBe(2);
        // one event went in and came back out, and interactions share the same level
        expect(sumOf(bot.metrics(), 'seedcord.dispatch.in_flight')).toBe(0);
    });

    it('writes an exception record and counts a fault for an event handler that threw', async () => {
        await using bot = booted();

        bot.fire('unhandledEventError', { error: new Error('handler blew up'), name: 'messageCreate' });
        await bot.flush();

        expect(sumOf(bot.metrics(), 'seedcord.faults')).toBe(1);
        const [record] = bot.records.getFinishedLogRecords();
        expect(String(record?.body)).toBe('handler blew up');
        expect(record?.attributes['seedcord.origin']).toBe('event:messageCreate');
    });

    it('reports the client websocket ping and status as gauges', async () => {
        await using bot = booted();
        await bot.flush();

        expect(sumOf(bot.metrics(), 'seedcord.gateway.ws.ping')).toBe(84);
        expect(sumOf(bot.metrics(), 'seedcord.gateway.status')).toBe(2);
    });

    it('stops reading the bus and the client after stop', async () => {
        await using bot = booted();

        bot.gateway.stop();
        bot.fire('unhandledEventError', { error: new Error('late'), name: 'messageCreate' });
        await bot.flush();

        expect(bot.records.getFinishedLogRecords()).toEqual([]);
    });
});
