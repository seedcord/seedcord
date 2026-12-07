import { logs, SpanStatusCode } from '@opentelemetry/api';
import { InMemoryLogRecordExporter, LoggerProvider, SimpleLogRecordProcessor } from '@opentelemetry/sdk-logs';
import { Logger, LoggerChannelRegistry } from '@seedcord/logger';
import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test';

import { OtelLogSink } from '#src/OtelLogSink';
import { CapturingSpanProcessor } from '#tests/utils/capture';
import { boot, resetOtel } from '#tests/utils/host';

import type { LoggerProvider as ApiLoggerProvider, Logger as ApiLogger } from '@opentelemetry/api';
import type { LogRecord } from '@seedcord/types';

beforeEach(resetOtel);
afterEach(resetOtel);

function recordWithSink(sink: OtelLogSink): void {
    LoggerChannelRegistry.instance.configure({ sinks: [sink] });
}

function record(level: LogRecord['level'], message: string): LogRecord {
    return { level, message, label: 'Probe', channel: 'default', timestamp: Date.now() };
}

describe('OtelLogSink', () => {
    it('sends log lines to whatever logger provider is registered, without the plugin attached', () => {
        const exporter = new InMemoryLogRecordExporter();
        logs.setGlobalLoggerProvider(new LoggerProvider({ processors: [new SimpleLogRecordProcessor({ exporter })] }));

        recordWithSink(new OtelLogSink());
        try {
            new Logger('Probe').info('hello otel');
        } finally {
            LoggerChannelRegistry.instance.configure({});
        }

        const [emitted] = exporter.getFinishedLogRecords();
        expect(String(emitted?.body)).toBe('hello otel');
        expect(emitted?.severityText).toBe('info');
        expect(emitted?.attributes['seedcord.channel']).toBe('default');
    });

    it('reads its trace and span ids off the dispatch that wrote the line', async () => {
        const records = new InMemoryLogRecordExporter();
        const spans = new CapturingSpanProcessor();
        await using booted = boot({
            sdkConfig: {
                trace: { spanProcessors: [spans] },
                logs: { processors: [new SimpleLogRecordProcessor({ exporter: records })] }
            }
        });

        recordWithSink(new OtelLogSink());
        try {
            await booted.otel.aroundDispatch(
                {
                    phase: 'dispatch',
                    handler: null,
                    // justified: core hands the hook a DispatchContext, and the plugin reads id, kind, route, routeId, fallback
                    dispatch: {
                        id: 'dispatch-id',
                        kind: 'slash',
                        route: 'ban',
                        routeId: 'slash:ban',
                        fallback: false
                    } as unknown as never
                },
                () => {
                    new Logger('Probe').warn('inside the dispatch');
                    return new Promise((resolve) => resolve({ outcome: 'handled' }));
                }
            );
        } finally {
            LoggerChannelRegistry.instance.configure({});
        }

        const dispatch = spans.spans.find((span) => span.name === 'slash:ban');
        const [emitted] = records.getFinishedLogRecords();
        expect(emitted?.spanContext?.spanId).toBe(dispatch?.spanContext().spanId);
        expect(dispatch?.status.code).toBe(SpanStatusCode.UNSET);
    });

    it('swallows what emit throws, so the logger keeps its other sinks', () => {
        // justified: a provider stub, standing in for one whose emit path is broken
        const throwing: ApiLoggerProvider = {
            getLogger: (): ApiLogger => ({
                enabled: () => true,
                emit: () => {
                    throw new Error('boom');
                }
            })
        };
        logs.setGlobalLoggerProvider(throwing);

        const sink = new OtelLogSink();
        expect(() => sink.onLog(record('error', 'nope'))).not.toThrow();
    });
});
