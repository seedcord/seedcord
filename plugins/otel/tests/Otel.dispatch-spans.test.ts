import { context, INVALID_TRACEID, trace, SpanStatusCode } from '@opentelemetry/api';
import { InMemoryLogRecordExporter, SimpleLogRecordProcessor } from '@opentelemetry/sdk-logs';
import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test';

import { CapturingSpanProcessor } from '#tests/utils/capture';
import { boot, bootOn, resetOtel, TestHost } from '#tests/utils/host';

import type { Booted } from '#tests/utils/host';
import type { ReadableSpan } from '@opentelemetry/sdk-trace';
import type { DispatchEvent } from '@seedcord/core';

beforeEach(resetOtel);
afterEach(resetOtel);

/** A gateway Core exposes `bot`, which the plugin reads to tell the transports apart. */
class GatewayTestHost extends TestHost {
    public readonly bot = { client: {} };
}

interface EventFixture {
    readonly phase: DispatchEvent['phase'];
    readonly handler?: string | null;
    readonly kind?: string;
    readonly route?: string;
}

function dispatchEvent({ phase, handler = null, kind = 'slash', route = 'ban' }: EventFixture): DispatchEvent {
    return {
        phase,
        handler,
        // justified: core hands the hook a DispatchContext, and the plugin reads id, kind, route, routeId, fallback
        dispatch: {
            id: 'dispatch-id',
            kind,
            route,
            routeId: `${kind}:${route}`,
            fallback: false
        } as unknown as DispatchEvent['dispatch']
    };
}

interface Spanned extends Booted {
    spans: ReadableSpan[];
    records: InMemoryLogRecordExporter;
}

function spannedHost(options: Parameters<typeof bootOn>[1] = {}, hostKind: typeof TestHost = TestHost): Spanned {
    const spans = new CapturingSpanProcessor();
    const records = new InMemoryLogRecordExporter();
    const booted = bootOn(hostKind, {
        ...options,
        sdkConfig: {
            ...options.sdkConfig,
            trace: { spanProcessors: [spans] },
            logs: { processors: [new SimpleLogRecordProcessor({ exporter: records })] }
        }
    });
    return { ...booted, spans: spans.spans, records };
}

describe('Otel dispatch spans', () => {
    it('starts each dispatch as its own root on gateway', async () => {
        await using booted = spannedHost({}, GatewayTestHost);

        await booted.otel.aroundDispatch(
            dispatchEvent({ phase: 'dispatch' }),
            () => new Promise((resolve) => resolve({ outcome: 'handled' }))
        );

        expect(booted.spans).toHaveLength(1);
        expect(booted.spans[0]?.parentSpanContext).toBeUndefined();
    });

    it('nests a dispatch under the incoming request span on http', async () => {
        await using booted = spannedHost();

        const request = trace.getTracer('probe').startSpan('GET /');
        await context.with(trace.setSpan(context.active(), request), async () => {
            await booted.otel.aroundDispatch(
                dispatchEvent({ phase: 'dispatch' }),
                () =>
                    new Promise((resolve) =>
                        resolve({
                            outcome: 'handled'
                        })
                    )
            );
        });

        expect(booted.spans[0]?.parentSpanContext?.spanId).toBe(request.spanContext().spanId);
    });

    it('nests each phase span under the dispatch span', async () => {
        await using booted = spannedHost();

        await booted.otel.aroundDispatch(dispatchEvent({ phase: 'dispatch' }), async () => {
            await booted.otel.aroundDispatch(
                dispatchEvent({ phase: 'handler', handler: 'BanCommand' }),
                () =>
                    new Promise((resolve) =>
                        resolve({
                            outcome: 'handled'
                        })
                    )
            );
            return { outcome: 'handled' };
        });

        // the phase span ends inside the dispatch, and capture order puts it first
        const dispatch = booted.spans.find((span) => span.name === 'slash:ban');
        const handler = booted.spans.find((span) => span.name === 'handler');
        expect(dispatch).toBeDefined();
        expect(handler?.parentSpanContext?.spanId).toBe(dispatch?.spanContext().spanId);
        expect(handler?.attributes['seedcord.phase']).toBe('handler');
        expect(handler?.attributes['seedcord.handler']).toBe('BanCommand');
        expect(handler?.attributes['seedcord.dispatch.id']).toBe('dispatch-id');
    });

    it('writes the route, kind, and fallback on the dispatch span', async () => {
        await using booted = spannedHost();

        await booted.otel.aroundDispatch(
            dispatchEvent({ phase: 'dispatch' }),
            () => new Promise((resolve) => resolve({ outcome: 'handled' }))
        );

        const [span] = booted.spans;
        expect(span?.name).toBe('slash:ban');
        expect(span?.attributes['seedcord.route']).toBe('slash:ban');
        expect(span?.attributes['discord.interaction.kind']).toBe('slash');
        expect(span?.attributes['seedcord.fallback']).toBe(false);
        expect(span?.attributes['seedcord.dispatch.id']).toBe('dispatch-id');
    });

    it('uses the event name for an event dispatch', async () => {
        await using booted = spannedHost({}, GatewayTestHost);

        await booted.otel.aroundDispatch(
            dispatchEvent({ phase: 'dispatch', kind: 'event', route: 'messageCreate' }),
            () => new Promise((resolve) => resolve({ outcome: 'handled', handlers: [] }))
        );

        expect(booted.spans[0]?.name).toBe('event:messageCreate');
        expect(booted.spans[0]?.attributes['discord.event.name']).toBe('messageCreate');
    });

    it('ends a failed dispatch with status ERROR, error.type, and an exception record tied to the span', async () => {
        await using booted = spannedHost();

        await booted.otel.aroundDispatch(
            dispatchEvent({ phase: 'dispatch' }),
            () =>
                new Promise((resolve) =>
                    resolve({
                        outcome: 'failed',
                        caught: new Error('boom')
                    })
                )
        );

        const [span] = booted.spans;
        expect(span?.status.code).toBe(SpanStatusCode.ERROR);
        expect(span?.attributes['error.type']).toBe('Error');

        const [record] = booted.records.getFinishedLogRecords();
        expect(String(record?.body)).toContain('boom');
        expect(record?.spanContext?.spanId).toBe(span?.spanContext().spanId);
        expect(record?.attributes['seedcord.dispatch.id']).toBe('dispatch-id');
        expect(record?.attributes['error.type']).toBe('Error');
    });

    it('leaves a refused dispatch without an error status', async () => {
        await using booted = spannedHost();

        await booted.otel.aroundDispatch(
            dispatchEvent({ phase: 'dispatch' }),
            () =>
                new Promise((resolve) =>
                    resolve({
                        outcome: 'refused',
                        caught: new Error('not allowed')
                    })
                )
        );

        expect(booted.spans[0]?.status.code).toBe(SpanStatusCode.UNSET);
        expect(booted.records.getFinishedLogRecords()).toEqual([]);
    });

    it('skips autocomplete dispatches unless the bot opts in', async () => {
        await using booted = spannedHost();

        let ran = false;
        await booted.otel.aroundDispatch(
            dispatchEvent({ phase: 'dispatch', kind: 'autocomplete', route: 'search' }),
            () => {
                ran = true;
                return new Promise((resolve) => resolve({ outcome: 'handled' }));
            }
        );

        expect(ran).toBe(true);
        expect(booted.spans).toEqual([]);
    });

    it('gives autocomplete dispatches spans when the bot opts in', async () => {
        await using booted = spannedHost({ autocomplete: true }, GatewayTestHost);

        await booted.otel.aroundDispatch(
            dispatchEvent({ phase: 'dispatch', kind: 'autocomplete', route: 'search' }),
            () => new Promise((resolve) => resolve({ outcome: 'handled' }))
        );

        expect(booted.spans).toHaveLength(1);
    });

    it('skips the spans a filter matches, and still runs the dispatch', async () => {
        await using booted = spannedHost({ filter: (dispatch) => dispatch.routeId === 'slash:quiet' });

        let ran = false;
        await booted.otel.aroundDispatch(dispatchEvent({ phase: 'dispatch', route: 'quiet' }), () => {
            ran = true;
            return new Promise((resolve) => resolve({ outcome: 'handled' }));
        });

        expect(ran).toBe(true);
        expect(booted.spans).toEqual([]);
    });

    it('skips every span with traces off', async () => {
        await using _booted = boot({ traces: false });

        const span = trace.getTracer('probe').startSpan('probe.span');

        expect(span.spanContext().traceId).toBe(INVALID_TRACEID);
    });

    it('ends the span and rethrows when the hook itself breaks', async () => {
        await using booted = spannedHost();

        await expect(
            booted.otel.aroundDispatch(dispatchEvent({ phase: 'dispatch' }), () => {
                throw new Error('hook bug');
            })
        ).rejects.toThrow('hook bug');

        expect(booted.spans).toHaveLength(1);
        expect(booted.spans[0]?.status.code).toBe(SpanStatusCode.ERROR);
    });
});
