import { context, SpanStatusCode, trace } from '@opentelemetry/api';
import { InteractionKind, Silence } from '@seedcord/core';
import { describe, expect, it } from 'vite-plus/test';

import { attributesOf, boot } from '#tests/utils/bot';
import { discordPost } from '#tests/utils/host';

describe('dispatch spans', () => {
    it('writes a span per dispatch with a child per step, all carrying the dispatch id', async () => {
        await using bot = await boot();

        const dispatch = await bot.dispatch({ route: 'ban', handler: 'Ban' });

        const spans = bot.spans();
        const root = spans.find((span) => span.name === 'slash:ban');
        expect(root?.attributes).toMatchObject({
            'seedcord.dispatch.id': dispatch.id,
            'seedcord.route': 'slash:ban',
            'discord.interaction.kind': 'slash'
        });
        const steps = spans.filter((span) => span.parentSpanContext?.spanId === root?.spanContext().spanId);
        expect(steps.map((span) => span.name)).toEqual(['members', 'middleware', 'gates', 'handler']);
        expect(attributesOf(steps, 'handler')).toMatchObject({
            'seedcord.dispatch.id': dispatch.id,
            'seedcord.phase': 'handler',
            'seedcord.handler': 'Ban'
        });
    });

    it('nests a span that the handler starts under its step', async () => {
        await using bot = await boot();

        await bot.dispatch({ execute: () => Promise.resolve(trace.getTracer('bot').startSpan('lookup').end()) });

        const spans = bot.spans();
        const handler = spans.find((span) => span.name === 'handler');
        expect(spans.find((span) => span.name === 'lookup')?.parentSpanContext?.spanId).toBe(
            handler?.spanContext().spanId
        );
    });

    it('marks the failed step and the dispatch with ERROR and the error class', async () => {
        await using bot = await boot();

        await bot.dispatch({ execute: () => Promise.reject(new RangeError('bad index')) });

        for (const name of ['slash:ping', 'handler']) {
            const span = bot.spans().find((candidate) => candidate.name === name);
            expect(span?.status.code).toBe(SpanStatusCode.ERROR);
            expect(span?.attributes['error.type']).toBe('RangeError');
        }
    });

    it('records how the dispatch and each step ended in seedcord.outcome', async () => {
        await using bot = await boot();

        await bot.dispatch({ execute: () => Promise.reject(new Silence()) });

        const outcomes = bot.spans().map((span) => [span.name, span.attributes['seedcord.outcome']]);
        expect(outcomes).toEqual([
            ['members', 'handled'],
            ['middleware', 'handled'],
            ['gates', 'handled'],
            ['handler', 'refused'],
            ['slash:ping', 'refused']
        ]);
        expect(bot.spans().every((span) => span.status.code !== SpanStatusCode.ERROR)).toBe(true);
    });

    it('nests an http dispatch under the request span and gives a gateway dispatch a new trace', async () => {
        for (const transport of ['http', 'gateway'] as const) {
            await using bot = await boot({ transport });
            const request = trace.getTracer('server').startSpan('POST /interactions');

            await context.with(trace.setSpan(context.active(), request), () => bot.dispatch());
            request.end();

            const root = bot.spans().find((span) => span.name === 'slash:ping');
            expect(root, transport).toBeDefined();
            const parent = root?.parentSpanContext?.spanId;
            expect(parent === request.spanContext().spanId, transport).toBe(transport === 'http');
        }
    });

    it('nests a gateway dispatch under the request that delivered it, like a webhook event', async () => {
        await using bot = await boot({ transport: 'gateway' });

        await discordPost(bot.host, 'webhookEvent', () =>
            bot.dispatch({ execute: async () => void (await bot.dispatch({ route: 'nested' })) })
        );

        const request = bot.spans().find((span) => span.name === 'POST');
        const dispatches = bot.spans().filter((span) => span.name.startsWith('slash:'));
        expect(dispatches.map((span) => span.name)).toEqual(['slash:nested', 'slash:ping']);
        for (const dispatch of dispatches) {
            expect(dispatch.parentSpanContext?.spanId).toBe(request?.spanContext().spanId);
        }
    });

    it('records the steps of a gateway dispatch that starts inside a skipped one', async () => {
        await using bot = await boot({
            transport: 'gateway',
            options: { skip: (dispatch) => dispatch.routeId === 'slash:ping' }
        });

        const nestedInsideSkipped = async (): Promise<void> => {
            await bot.dispatch({ execute: async () => void (await bot.dispatch({ route: 'nested' })) });
        };

        await nestedInsideSkipped();
        await discordPost(bot.host, 'webhookEvent', nestedInsideSkipped);

        const steps = ['members', 'middleware', 'gates', 'handler', 'slash:nested'];
        expect(bot.spans().map((span) => span.name)).toEqual([...steps, ...steps, 'POST']);
        const [outside, inside] = bot.spans().filter((span) => span.name === 'slash:nested');
        const request = bot.spans().find((span) => span.name === 'POST');
        expect(outside?.parentSpanContext).toBeUndefined();
        expect(inside?.parentSpanContext?.spanId).toBe(request?.spanContext().spanId);
    });

    it('skips autocomplete by default, and skips each dispatch that skip() returns true for', async () => {
        await using bot = await boot({ options: { skip: (dispatch) => dispatch.routeId === 'slash:ping' } });

        await bot.dispatch({ kind: InteractionKind.Autocomplete, route: 'search' });
        await bot.dispatch();

        expect(bot.spans()).toEqual([]);
    });

    it("doesn't let a skipped dispatch write to the request span around it", async () => {
        await using bot = await boot({ options: { skip: () => true } });
        const request = trace.getTracer('server').startSpan('POST /interactions');

        await context.with(trace.setSpan(context.active(), request), () =>
            bot.dispatch({
                execute: () => Promise.resolve(void trace.getActiveSpan()?.setAttributes({ 'ban.history': 3 }))
            })
        );
        request.end();

        expect(attributesOf(bot.spans(), 'POST /interactions')).not.toHaveProperty('ban.history');
    });

    it("applies skip()'s answer for a dispatch to all of its steps", async () => {
        let skipped = false;
        await using bot = await boot({ options: { skip: () => (skipped = !skipped) } });

        await bot.dispatch();

        expect(bot.spans()).toEqual([]);
    });

    it('traces autocomplete once you opt in', async () => {
        await using bot = await boot({ options: { autocomplete: true } });

        await bot.dispatch({ kind: InteractionKind.Autocomplete, route: 'search' });

        expect(bot.spans().map((span) => span.name)).toContain('autocomplete:search');
    });
});
