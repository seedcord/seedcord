import { metrics } from '@opentelemetry/api';
import { InMemoryLogRecordExporter, SimpleLogRecordProcessor } from '@opentelemetry/sdk-logs';
import {
    AggregationTemporality,
    InMemoryMetricExporter,
    PeriodicExportingMetricReader
} from '@opentelemetry/sdk-metrics';
import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test';

import { BusBridge } from '#src/busBridge';
import { SCOPE } from '#src/names';
import { FakeBus } from '#tests/utils/fakeBus';
import { boot, resetOtel } from '#tests/utils/host';

import type { OtelUserData } from '#src/types/Otel';
import type { ResourceMetrics } from '@opentelemetry/sdk-metrics';

beforeEach(resetOtel);
afterEach(resetOtel);

// an hour: the reader's interval never elapses in a test, and forceFlush does the collecting
const HOUR_MS = 3_600_000;

interface BridgeBooted extends AsyncDisposable {
    fire(key: string, data?: unknown): void;
    flush(): Promise<void>;
    metrics(): ResourceMetrics[];
    records: InMemoryLogRecordExporter;
    bridge: BusBridge;
    /** A second bridge on its own bus, sharing this boot's providers. */
    busWith(userData?: OtelUserData): { fire(key: string, data?: unknown): void; bridge: BusBridge };
}

function booted(): BridgeBooted {
    const exporter = new InMemoryMetricExporter(AggregationTemporality.CUMULATIVE);
    const reader = new PeriodicExportingMetricReader({ exporter, exportIntervalMillis: HOUR_MS });
    const records = new InMemoryLogRecordExporter();
    const bot = boot({
        sdkConfig: {
            metrics: { readers: [reader] },
            logs: { processors: [new SimpleLogRecordProcessor({ exporter: records })] }
        }
    });

    const onBus: BridgeBooted['busWith'] = (userData?: OtelUserData) => {
        const bus = new FakeBus();
        const bridge = new BusBridge(bus, { meter: metrics.getMeter(SCOPE), traces: true, userData });
        bridge.start();
        return { fire: (key: string, data?: unknown) => bus.fire(key, data), bridge };
    };
    const first = onBus();

    return {
        fire: first.fire.bind(undefined),
        flush: () => reader.forceFlush(),
        metrics: () => exporter.getMetrics(),
        records,
        bridge: first.bridge,
        busWith: onBus,
        [Symbol.asyncDispose]: () => bot.otel.dispose()
    };
}

function findMetric(
    metrics: ResourceMetrics[],
    name: string
): { attributes: Record<string, unknown>; count: number; sum: number } | undefined {
    let count = 0;
    let sum = 0;
    let attributes: Record<string, unknown> | undefined;
    for (const resource of metrics) {
        for (const scope of resource.scopeMetrics) {
            for (const metric of scope.metrics) {
                if (!(metric.descriptor.name === name)) {
                    continue;
                }

                for (const point of metric.dataPoints) {
                    attributes ??= point.attributes;
                    // a histogram value counts and sums. a scalar value is the number itself
                    if (typeof point.value === 'number') {
                        count += 1;
                        sum += point.value;
                    } else {
                        count += point.value.count;
                        sum += point.value.sum ?? 0;
                    }
                }
            }
        }
    }
    return attributes === undefined ? undefined : { attributes, count, sum };
}

describe('Otel bus bridge', () => {
    it('records dispatch duration and queue time under route, kind, outcome, and fallback', async () => {
        await using bot = booted();

        bot.fire('interactionDispatched', {
            dispatchId: 'dispatch-id',
            routeId: 'slash:ban',
            interactionId: 'interaction-id',
            kind: 'slash',
            outcome: 'handled',
            fallback: false,
            userId: null,
            guildId: null,
            durationMs: 1500,
            queuedMs: 300
        });
        // a host clock behind Discord's reads negative, and otel histograms reject negative
        // measurements, and that dispatch never reaches the queue-time histogram
        bot.fire('interactionDispatched', {
            dispatchId: 'dispatch-id-2',
            routeId: 'slash:ban',
            interactionId: 'interaction-id-2',
            kind: 'slash',
            outcome: 'handled',
            fallback: false,
            userId: null,
            guildId: null,
            durationMs: 1500,
            queuedMs: -300
        });
        await bot.flush();

        expect(findMetric(bot.metrics(), 'seedcord.dispatch.duration')).toMatchObject({
            sum: 3,
            count: 2,
            attributes: {
                'seedcord.route': 'slash:ban',
                'discord.interaction.kind': 'slash',
                'seedcord.outcome': 'handled',
                'seedcord.fallback': false
            }
        });
        expect(findMetric(bot.metrics(), 'seedcord.dispatch.queued')).toMatchObject({ sum: 0.3, count: 1 });
    });

    it('counts interactions that arrive and dispatches in flight', async () => {
        await using bot = booted();

        bot.fire('anyInteraction', {});
        bot.fire('interactionDispatching', {});
        bot.fire('interactionDispatching', {});
        bot.fire('interactionDispatched', {
            durationMs: 10,
            queuedMs: 0,
            routeId: 'slash:ban',
            kind: 'slash',
            outcome: 'handled',
            fallback: false
        });
        await bot.flush();

        expect(findMetric(bot.metrics(), 'seedcord.interactions.received')?.sum).toBe(1);
        expect(findMetric(bot.metrics(), 'seedcord.dispatch.in_flight')?.sum).toBe(1);
    });

    it('records each reply write under method and outcome', async () => {
        await using bot = booted();

        bot.fire('responseAttempted', {
            dispatchId: 'dispatch-id',
            routeId: 'slash:ban',
            interactionId: 'interaction-id',
            method: 'reply',
            durationMs: 250,
            outcome: 'sent',
            messageId: null,
            body: null
        });
        await bot.flush();

        expect(findMetric(bot.metrics(), 'seedcord.response.duration')).toMatchObject({
            sum: 0.25,
            count: 1,
            attributes: { 'seedcord.response.method': 'reply', 'seedcord.outcome': 'sent' }
        });
    });

    it('writes an exception record and counts a fault for each failure key', async () => {
        await using bot = booted();

        bot.fire('unknownException', {
            uuid: 'uuid',
            dispatchId: null,
            error: new Error('process-level'),
            origin: 'slash:ban'
        });
        bot.fire('unhandledInteractionError', {
            error: new Error('interaction blew up'),
            interactionId: 'interaction-id'
        });
        await bot.flush();

        expect(findMetric(bot.metrics(), 'seedcord.faults')?.count).toBe(2);

        const bodies = bot.records.getFinishedLogRecords().map((record) => String(record.body));
        expect(bodies).toContain('process-level');
        expect(bodies).toContain('interaction blew up');
        expect(bot.records.getFinishedLogRecords()[0]?.attributes['seedcord.origin']).toBe('slash:ban');
    });

    it('puts user data on exception records only when the bot opts in', async () => {
        await using bot = booted();
        const plain = bot.busWith();
        const opted = bot.busWith({ userIds: true, guildIds: true, optionValues: true });

        plain.fire('unknownException', {
            uuid: 'uuid',
            dispatchId: 'dispatch-id',
            error: new Error('boom'),
            origin: 'slash:ban',
            user: { id: 'user-id', username: 'tester' },
            guild: { id: 'guild-id', name: 'Test Guild' }
        });
        opted.fire('handledException', {
            denial: new Error('refused'),
            uuid: 'uuid',
            dispatchId: 'dispatch-id',
            origin: 'slash:ban',
            source: {
                kind: 'interaction',
                interactionKind: 'slash',
                command: 'ban',
                customId: null,
                userId: 'user-id',
                guildId: 'guild-id',
                channelId: null,
                interactionId: 'interaction-id',
                raw: { data: { options: [{ name: 'reason', value: 'spam' }] } }
            }
        });

        const [plainRecord, optedRecord] = bot.records.getFinishedLogRecords();
        expect(plainRecord?.attributes['discord.user.id']).toBeUndefined();
        expect(optedRecord?.attributes['discord.user.id']).toBe('user-id');
        expect(optedRecord?.attributes['discord.guild.id']).toBe('guild-id');
        expect(optedRecord?.attributes.reason).toBe('spam');
    });

    it('reports node runtime metrics alongside the plugin instruments', async () => {
        await using bot = booted();
        await bot.flush();

        const names = bot
            .metrics()
            .flatMap((resource) => resource.scopeMetrics)
            .flatMap((scope) => scope.metrics)
            .map((metric) => metric.descriptor.name);
        expect(names.some((name) => name.startsWith('nodejs.'))).toBe(true);
    });

    it('stops reading the bus after stop', async () => {
        await using bot = booted();

        bot.bridge.stop();
        bot.fire('unknownException', { uuid: 'uuid', dispatchId: null, error: new Error('late'), origin: 'slash:ban' });
        await bot.flush();

        expect(bot.records.getFinishedLogRecords()).toEqual([]);
    });
});
