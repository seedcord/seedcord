import { context, SpanStatusCode, trace } from '@opentelemetry/api';
import { describe, expect, it } from 'vite-plus/test';

import { attributesOf, boot } from '#tests/utils/bot';

describe('dispatch spans', () => {
    it('writes a span per dispatch with a child per step, all carrying the dispatch id', async () => {
        await using bot = await boot();

        const dispatch = await bot.dispatch({
            route: 'ban',
            handler: 'Ban',
            steps: [{ phase: 'members' }, { phase: 'gates' }, { phase: 'handler' }]
        });

        const spans = bot.spans();
        const root = spans.find((span) => span.name === 'slash:ban');
        expect(root?.attributes).toMatchObject({
            'seedcord.dispatch.id': dispatch.id,
            'seedcord.route': 'slash:ban',
            'discord.interaction.kind': 'slash'
        });
        const steps = spans.filter((span) => span.parentSpanContext?.spanId === root?.spanContext().spanId);
        expect(steps.map((span) => span.name)).toEqual(['members', 'gates', 'handler']);
        expect(attributesOf(steps, 'handler')).toMatchObject({
            'seedcord.dispatch.id': dispatch.id,
            'seedcord.phase': 'handler',
            'seedcord.handler': 'Ban'
        });
    });

    it('nests a span that the handler starts under its step', async () => {
        await using bot = await boot();

        await bot.dispatch({
            steps: [
                {
                    phase: 'handler',
                    run: () => {
                        trace.getTracer('bot').startSpan('lookup').end();
                        return Promise.resolve();
                    }
                }
            ]
        });

        const spans = bot.spans();
        const handler = spans.find((span) => span.name === 'handler');
        expect(spans.find((span) => span.name === 'lookup')?.parentSpanContext?.spanId).toBe(
            handler?.spanContext().spanId
        );
    });

    it("marks the failed step and the dispatch with ERROR and the error class, and doesn't write a record", async () => {
        await using bot = await boot();

        await bot.dispatch({
            steps: [
                {
                    phase: 'handler',
                    run: () => Promise.reject(new RangeError('bad index'))
                }
            ]
        });

        for (const name of ['slash:ping', 'handler']) {
            const span = bot.spans().find((candidate) => candidate.name === name);
            expect(span?.status.code).toBe(SpanStatusCode.ERROR);
            expect(span?.attributes['error.type']).toBe('RangeError');
        }
        expect(bot.records()).toEqual([]);
    });

    it('nests an http dispatch under the request span and gives a gateway dispatch a new trace', async () => {
        for (const transport of ['http', 'gateway'] as const) {
            await using bot = await boot({ transport });
            const request = trace.getTracer('server').startSpan('POST /interactions');

            await context.with(trace.setSpan(context.active(), request), () => bot.dispatch());
            request.end();

            const root = bot.spans().find((span) => span.name === 'slash:ping');
            const parent = root?.parentSpanContext?.spanId;
            expect(parent === request.spanContext().spanId, transport).toBe(transport === 'http');
        }
    });

    it('skips autocomplete by default, and skips each dispatch that skip() returns true for', async () => {
        await using bot = await boot({ options: { skip: (dispatch) => dispatch.routeId === 'slash:ping' } });

        await bot.dispatch({ kind: 'autocomplete', route: 'search' });
        await bot.dispatch();

        expect(bot.spans()).toEqual([]);
    });

    it("doesn't let a skipped dispatch write to the request span around it", async () => {
        await using bot = await boot({ options: { skip: () => true } });
        const request = trace.getTracer('server').startSpan('POST /interactions');

        await context.with(trace.setSpan(context.active(), request), () =>
            bot.dispatch({
                steps: [
                    {
                        phase: 'handler',
                        run: () => {
                            trace.getActiveSpan()?.setAttributes({ 'ban.history': 3 });
                            return Promise.resolve();
                        }
                    }
                ]
            })
        );
        request.end();

        expect(attributesOf(bot.spans(), 'POST /interactions')).not.toHaveProperty('ban.history');
    });

    it("applies skip()'s answer for a dispatch to all of its steps", async () => {
        let skipped = false;
        await using bot = await boot({ options: { skip: () => (skipped = !skipped) } });

        await bot.dispatch({ steps: [{ phase: 'members' }, { phase: 'gates' }, { phase: 'handler' }] });

        expect(bot.spans()).toEqual([]);
    });

    it('traces autocomplete once you opt in', async () => {
        await using bot = await boot({ options: { autocomplete: true } });

        await bot.dispatch({ kind: 'autocomplete', route: 'search' });

        expect(bot.spans().map((span) => span.name)).toContain('autocomplete:search');
    });
});
