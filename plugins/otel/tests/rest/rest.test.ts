import { SpanStatusCode } from '@opentelemetry/api';
import { ATTR_HTTP_RESPONSE_STATUS_CODE } from '@opentelemetry/semantic-conventions';
import { describe, expect, it } from 'vite-plus/test';

import { attachOtel, boot } from '#tests/utils/bot';
import { startFakeDiscord } from '#tests/utils/fakeDiscord';

import type { Bot } from '#tests/utils/bot';

const CHANNEL = '123456789012345678';
const AFTER = '234567890123456789';
// the span has to redact this query. digits can still be a phone number that identifies a user
const SEARCHED = '4155550123';
const TOKEN = 'interaction-token';

async function respond(bot: Bot): Promise<void> {
    await bot.host.rest.post(`/interactions/${CHANNEL}/${TOKEN}/callback`, { body: {} });
}

describe('REST spans', () => {
    it('gives a REST call its route as the span name and keeps ids and tokens out of every attribute', async () => {
        await using bot = await boot();

        await bot.dispatch({
            steps: [
                {
                    phase: 'handler',
                    run: async () => {
                        await bot.host.rest.get(`/channels/${CHANNEL}/messages`, {
                            query: new URLSearchParams({ after: AFTER })
                        });
                        await bot.host.rest.post(`/interactions/${CHANNEL}/${TOKEN}/callback`, { body: {} });
                        await bot.host.rest.put(`/channels/${CHANNEL}/messages/${AFTER}/reactions/%F0%9F%91%8D/@me`);
                        await bot.host.rest.get(`/guilds/${CHANNEL}/members/search`, {
                            query: new URLSearchParams({ query: SEARCHED, limit: '5' })
                        });
                        // Routes.user('@me') writes @ as %40. both forms get one name
                        await bot.host.rest.get('/users/%40me');
                        await bot.host.rest.get('/users/@me');
                    }
                }
            ]
        });

        const spans = bot.spans();
        const handler = spans.find((span) => span.name === 'handler');
        const rest = spans.filter((span) => span.parentSpanContext?.spanId === handler?.spanContext().spanId);
        expect(rest.map((span) => span.name)).toEqual([
            'GET /channels/:id/messages',
            'POST /interactions/:id/:token/callback',
            'PUT /channels/:id/messages/:id/reactions/:reaction',
            'GET /guilds/:id/members/search',
            'GET /users/@me',
            'GET /users/@me'
        ]);
        // an undici span for Discord's host would also fail this because it reads every span
        const text = JSON.stringify(spans.map((span) => [span.name, span.attributes]));
        expect(text).not.toContain(CHANNEL);
        expect(text).not.toContain(AFTER);
        expect(text).not.toContain(TOKEN);
        expect(text).not.toContain(SEARCHED);
        expect(rest[0]?.attributes).toMatchObject({ 'url.query': 'after={id}' });
        expect(rest[3]?.attributes).toMatchObject({ 'url.query': 'query={value}&limit={value}' });
    });

    it("doesn't trace the REST calls inside a skipped dispatch", async () => {
        await using bot = await boot({ options: { skip: (dispatch) => dispatch.route === 'quiet' } });

        await bot.dispatch({ kind: 'autocomplete', steps: [{ phase: 'handler', run: () => respond(bot) }] });
        await bot.dispatch({ route: 'quiet', steps: [{ phase: 'handler', run: () => respond(bot) }] });

        expect(bot.spans()).toEqual([]);
    });

    it("leaves undici's own span name on a request to another host", async () => {
        await using bot = await boot();
        await using other = await startFakeDiscord();

        await fetch(`${other.url}/users/${CHANNEL}`);

        expect(bot.spans().map((span) => span.name)).toEqual(['GET']);
    });
});

describe('REST metrics', () => {
    it("times each call with traces off and doesn't write a span", async () => {
        await using bot = await boot({ options: { traces: false } });

        await bot.host.rest.get(`/channels/${CHANNEL}`);

        expect(await bot.points('seedcord.rest.duration')).toHaveLength(1);
        expect(bot.spans()).toEqual([]);
    });

    it.each(['server', 'edge'] as const)('traces and counts each call by route and status on %s', async (runtime) => {
        await using bot = await boot({ runtime });

        await bot.host.rest.get(`/channels/${CHANNEL}`);
        await bot.host.rest.get(`/channels/${CHANNEL}/rate-limited`);

        const requests = await bot.points('seedcord.rest.requests');
        expect(
            requests.map((point) => [
                point.attributes['discord.rest.route'],
                point.attributes[ATTR_HTTP_RESPONSE_STATUS_CODE],
                point.value
            ])
        ).toEqual([
            ['/channels/:id', 200, 1],
            ['/channels/:id/rate-limited', 200, 1]
        ]);
        const rateLimited = await bot.points('seedcord.rest.rate_limited');
        expect(rateLimited.map((point) => point.attributes)).toEqual([
            { 'discord.rest.route': '/channels/:id/rate-limited' }
        ]);
        expect(bot.spans().map((span) => span.name)).toEqual(['GET /channels/:id', 'GET /channels/:id/rate-limited']);
    });

    it('counts a failed call with its status and marks its span as an error', async () => {
        await using bot = await boot();

        await expect(bot.host.rest.get(`/channels/${CHANNEL}/missing`)).rejects.toThrow('Unknown Channel');

        const requests = await bot.points('seedcord.rest.requests');
        expect(requests.map((point) => [point.attributes[ATTR_HTTP_RESPONSE_STATUS_CODE], point.value])).toEqual([
            [404, 1]
        ]);
        expect(bot.spans()[0]?.status.code).toBe(SpanStatusCode.ERROR);
    });

    it('still runs a REST call after dispose', async () => {
        await using attached = await attachOtel();
        await attached.start().stop();

        await expect(attached.host.rest.get(`/channels/${CHANNEL}`)).resolves.toBeDefined();
    });
});
