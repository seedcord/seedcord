import { SpanKind, SpanStatusCode } from '@opentelemetry/api';
import { Plugin } from '@seedcord/core/plugin';
import { HostPlugins } from '@seedcord/types/internal';
import { describe, expect, it } from 'vite-plus/test';

import { boot } from '#tests/utils/bot';

import type { Bot } from '#tests/utils/bot';
import type { WorkAttributes } from '@seedcord/core/plugin';

async function answer(bot: Bot, url: string, status: number): Promise<void> {
    await bot.host[HostPlugins].around.request(
        () => ({ request: new Request(url), discord: undefined }),
        () => Promise.resolve(new Response(null, { status }))
    );
}

describe('web requests', () => {
    it('gives a request a server span with its path and status, without the query', async () => {
        await using bot = await boot();

        await answer(bot, 'https://bot.test/oauth/callback?code=secret-code', 302);

        const [span] = bot.spans();
        expect(span?.name).toBe('GET');
        expect(span?.kind).toBe(SpanKind.SERVER);
        expect(span?.status.code).toBe(SpanStatusCode.UNSET);
        expect(span?.attributes).toEqual({
            'http.request.method': 'GET',
            'url.path': '/oauth/callback',
            'http.response.status_code': 302
        });
    });

    it('gives a request that looks like an interaction a span, with the dispatch under it', async () => {
        await using bot = await boot();

        await bot.host[HostPlugins].around.request(
            () => ({ request: new Request('https://bot.test/', { method: 'POST' }), discord: 'interaction' }),
            async () => {
                await bot.dispatch();
                return new Response(null, { status: 202 });
            }
        );

        const request = bot.spans().find((span) => span.name === 'POST');
        const dispatch = bot.spans().find((span) => span.name === 'slash:ping');
        expect(request?.attributes['seedcord.request.discord']).toBe('interaction');
        expect(dispatch?.parentSpanContext?.spanId).toBe(request?.spanContext().spanId);
    });

    it('marks a request that answers with a 5xx as an error', async () => {
        await using bot = await boot();

        await answer(bot, 'https://bot.test/status', 503);

        const [span] = bot.spans();
        expect(span?.status.code).toBe(SpanStatusCode.ERROR);
        expect(span?.attributes['error.type']).toBe('503');
    });
});

describe('kv calls', () => {
    it('records each call by operation and collection, without the key', async () => {
        await using bot = await boot();
        const counts = bot.host.kv.collection<number>('count');

        await counts.set('1234', 1);
        await counts.get('1234');

        const attributes = [
            { 'seedcord.kv.operation': 'write', 'seedcord.kv.collection': 'app:count' },
            { 'seedcord.kv.operation': 'read', 'seedcord.kv.collection': 'app:count' }
        ];
        expect(bot.spans().map((span) => [span.name, span.attributes])).toEqual([
            ['kv write app:count', attributes[0]],
            ['kv read app:count', attributes[1]]
        ]);
        const points = await bot.points('seedcord.kv.duration');
        expect(points.map((point) => point.attributes)).toEqual(attributes);
    });
});

// stands in for any plugin that runs its own work, like a job on a timer, through this.around()
class Sync extends Plugin {
    public run(attributes: WorkAttributes, work: () => Promise<void>): Promise<void> {
        return this.around('sync', attributes, work);
    }
}

describe('plugin work', () => {
    it("uses the work's name for the span, with the plugin's key and the work's attributes", async () => {
        await using bot = await boot();
        const { sync } = bot.host.attach('sync', Sync);

        await sync.run({ table: 'users', plugin: 'other' }, () => Promise.resolve());

        expect(bot.spans().map((span) => [span.name, span.attributes])).toEqual([
            [
                'sync',
                {
                    'seedcord.work.plugin': 'sync',
                    'seedcord.work.name': 'sync',
                    'seedcord.work.attr.table': 'users',
                    'seedcord.work.attr.plugin': 'other'
                }
            ]
        ]);
        const points = await bot.points('seedcord.work.duration');
        expect(points.map((point) => point.attributes)).toEqual([
            { 'seedcord.work.plugin': 'sync', 'seedcord.work.name': 'sync' }
        ]);
    });

    it("doesn't read an http status from a failed work's error", async () => {
        await using bot = await boot();
        const failure = Object.assign(new Error('upstream'), { status: 503 });
        const { sync } = bot.host.attach('sync', Sync);

        const run = sync.run({}, () => Promise.reject(failure));

        await expect(run).rejects.toBe(failure);
        expect(bot.spans()[0]?.attributes).not.toHaveProperty('http.response.status_code');
    });
});
