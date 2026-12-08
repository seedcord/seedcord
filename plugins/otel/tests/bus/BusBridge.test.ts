import { SeverityNumber } from '@opentelemetry/api';
import { Fault } from '@seedcord/core';
import { describe, expect, it } from 'vite-plus/test';

import { boot } from '#tests/utils/bot';

import type { Bot } from '#tests/utils/bot';

const DISPATCHED = {
    dispatchId: 'dispatch-1',
    routeId: 'slash:ban',
    interactionId: 'interaction-1',
    kind: 'slash',
    outcome: 'handled',
    fallback: false,
    userId: '111111111111111111',
    guildId: '222222222222222222',
    durationMs: 250,
    queuedMs: 40
} as const;

function unknownException(bot: Bot, error: Error): void {
    bot.publish('unknownException', {
        uuid: crypto.randomUUID(),
        dispatchId: 'dispatch-1',
        error,
        origin: 'slash:ban',
        user: { id: DISPATCHED.userId, username: 'someone' },
        guild: { id: DISPATCHED.guildId, name: 'a guild' }
    });
}

describe('metrics from the bus', () => {
    it('records each interaction dispatch with its route, kind, and outcome, in seconds', async () => {
        await using bot = await boot();

        bot.publish('interactionDispatching', DISPATCHED);
        bot.publish('interactionDispatched', DISPATCHED);

        const [duration] = await bot.points('seedcord.dispatch.duration');
        expect(duration?.attributes).toEqual({
            'seedcord.route': 'slash:ban',
            'discord.interaction.kind': 'slash',
            'seedcord.outcome': 'handled',
            'seedcord.fallback': false
        });
        expect(duration?.value).toMatchObject({ count: 1, sum: 0.25 });
        const [queued] = await bot.points('seedcord.dispatch.queued');
        expect(queued?.value).toMatchObject({ sum: 0.04 });
        const [inFlight] = await bot.points('seedcord.dispatch.in_flight');
        expect(inFlight?.value).toBe(0);
    });

    it('records a 250ms dispatch and a 2s dispatch in different buckets', async () => {
        await using bot = await boot();

        bot.publish('interactionDispatched', { ...DISPATCHED, durationMs: 250 });
        bot.publish('interactionDispatched', { ...DISPATCHED, durationMs: 2000 });

        const [duration] = await bot.points('seedcord.dispatch.duration');
        const value = duration?.value;
        const counts = typeof value === 'object' ? value.buckets.counts : [];
        expect(counts.filter((count) => count > 0)).toEqual([1, 1]);
    });

    it('skips a negative queue time from a host clock behind Discord', async () => {
        await using bot = await boot();

        bot.publish('interactionDispatched', { ...DISPATCHED, queuedMs: -15 });

        expect(await bot.points('seedcord.dispatch.queued')).toEqual([]);
        expect(await bot.points('seedcord.dispatch.duration')).toHaveLength(1);
    });

    it('counts gateway events per handler, with the event duration', async () => {
        await using bot = await boot({ transport: 'gateway' });

        bot.publish('eventDispatched', {
            dispatchId: 'dispatch-2',
            name: 'messageCreate',
            outcome: 'handled',
            durationMs: 30,
            handlers: [
                { handler: 'Echo', outcome: 'handled' },
                { handler: 'Spam', outcome: 'failed' }
            ]
        });

        const [duration] = await bot.points('seedcord.event.duration');
        expect(duration?.attributes).toEqual({
            'discord.event.name': 'messageCreate',
            'seedcord.outcome': 'handled'
        });
        const handlers = await bot.points('seedcord.event.handlers');
        expect(handlers.map((point) => point.attributes)).toEqual([
            { 'seedcord.handler': 'Echo', 'seedcord.outcome': 'handled' },
            { 'seedcord.handler': 'Spam', 'seedcord.outcome': 'failed' }
        ]);
    });

    it('counts faults by error class and origin', async () => {
        await using bot = await boot();

        unknownException(bot, new TypeError('broke'));

        const [faults] = await bot.points('seedcord.faults');
        expect(faults?.attributes).toEqual({
            'error.type': 'TypeError',
            'seedcord.origin': 'slash:ban'
        });
    });
});

describe('exception records from the bus', () => {
    it('writes one record per fault, with the stack, inside the dispatch that failed', async () => {
        await using bot = await boot();
        const error = new TypeError('broke');

        await bot.dispatch({
            route: 'ban',
            steps: [{ phase: 'handler', run: () => Promise.reject(error) }],
            after: () => unknownException(bot, error)
        });

        const records = bot.records();
        expect(records).toHaveLength(1);
        expect(records[0]?.severityNumber).toBe(SeverityNumber.ERROR);
        expect(records[0]?.attributes).toMatchObject({
            'exception.type': 'TypeError',
            'exception.message': 'broke',
            'seedcord.origin': 'slash:ban',
            'seedcord.dispatch.id': 'dispatch-1'
        });
        expect(records[0]?.attributes['exception.stacktrace']).toContain('TypeError: broke');
        const dispatchSpan = bot.spans().find((span) => span.name === 'slash:ban');
        expect(records[0]?.spanContext?.traceId).toBe(dispatchSpan?.spanContext().traceId);
    });

    it("doesn't add user or guild ids to a record unless you opt in", async () => {
        await using bot = await boot();
        unknownException(bot, new Error('plain'));
        expect(bot.records()).toHaveLength(1);
        expect(bot.records()[0]?.attributes).not.toHaveProperty('discord.user.id');
        expect(bot.records()[0]?.attributes).not.toHaveProperty('discord.guild.id');
    });

    it('adds user and guild ids from both fault keys once you opt in', async () => {
        await using bot = await boot({ options: { userData: { userIds: true, guildIds: true } } });
        const ids = { 'discord.user.id': DISPATCHED.userId, 'discord.guild.id': DISPATCHED.guildId };

        unknownException(bot, new Error('unknown'));
        bot.publish('handledException', {
            denial: new Fault(),
            uuid: crypto.randomUUID(),
            dispatchId: 'dispatch-1',
            origin: 'slash:ban',
            source: {
                kind: 'interaction',
                interactionKind: 'slash',
                command: 'ban',
                customId: null,
                userId: DISPATCHED.userId,
                guildId: DISPATCHED.guildId,
                channelId: null,
                interactionId: 'interaction-1',
                raw: {}
            }
        });

        expect(bot.records().map((record) => record.attributes)).toEqual([
            expect.objectContaining(ids),
            expect.objectContaining({ ...ids, 'exception.type': 'Fault' })
        ]);
    });

    it('writes records when traces and metrics are both off', async () => {
        await using bot = await boot({ options: { traces: false, metrics: false } });

        bot.publish('unhandledInteractionError', { error: new Error('escaped'), interactionId: 'interaction-1' });

        expect(bot.records().map((record) => record.body)).toEqual(['escaped']);
    });
});
