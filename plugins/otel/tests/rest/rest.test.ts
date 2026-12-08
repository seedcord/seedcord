import { REST } from '@discordjs/rest';
import { ATTR_HTTP_RESPONSE_STATUS_CODE } from '@opentelemetry/semantic-conventions';
import { describe, expect, it } from 'vite-plus/test';

import { countRestRequests } from '#src/rest/countRestRequests';
import { boot } from '#tests/utils/bot';
import { startFakeDiscord } from '#tests/utils/fakeDiscord';
import { testMeter } from '#tests/utils/testMeter';

import type { Bot } from '#tests/utils/bot';

const CHANNEL = '123456789012345678';
const AFTER = '234567890123456789';
const SEARCHED = 'someusername';

async function respond(bot: Bot): Promise<void> {
    await bot.host.rest.post(`/interactions/${CHANNEL}/${TOKEN}/callback`, { body: {} });
}
// the redaction has to match a whole real-length token, dashes and underscores included
const TOKEN = `aW50ZXJhY3Rpb246${'x'.repeat(150)}_-y`;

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
                        await bot.host.rest.get('/users/%40me');
                    }
                }
            ]
        });

        const spans = bot.spans();
        const handler = spans.find((span) => span.name === 'handler');
        const rest = spans.filter((span) => span.parentSpanContext?.spanId === handler?.spanContext().spanId);
        expect(rest.map((span) => span.name)).toEqual([
            'GET /api/v10/channels/{id}/messages',
            'POST /api/v10/interactions/{id}/{token}/callback',
            'PUT /api/v10/channels/{id}/messages/{id}/reactions/{emoji}/@me',
            'GET /api/v10/guilds/{id}/members/search',
            'GET /api/v10/users/@me'
        ]);
        const text = JSON.stringify(rest.map((span) => span.attributes));
        expect(text).not.toContain(CHANNEL);
        expect(text).not.toContain(AFTER);
        expect(text).not.toContain(TOKEN);
        expect(text).not.toContain(SEARCHED);
        expect(rest[0]?.attributes).toMatchObject({ 'url.query': 'after={id}' });
        expect(rest[3]?.attributes).toMatchObject({ 'url.query': 'query={value}&limit=5' });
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

describe('REST counters', () => {
    it("records undici's request duration with traces off and doesn't write a span", async () => {
        await using bot = await boot({ options: { traces: false } });

        await bot.host.rest.get(`/channels/${CHANNEL}`);

        expect(await bot.points('http.client.request.duration')).toHaveLength(1);
        expect(bot.spans()).toEqual([]);
    });

    it("doesn't make the REST client clone each response on a server", async () => {
        await using bot = await boot();

        // @discordjs/rest clones the response for its listeners only while one is attached
        expect(bot.host.rest.listenerCount('response')).toBe(0);
    });

    it('counts each response by route and status on Workers, and each rate limit by route', async () => {
        await using bot = await boot({ runtime: 'edge' });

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
            ['/channels/:id/rate-limited', 429, 1],
            ['/channels/:id/rate-limited', 200, 1]
        ]);
        const rateLimited = await bot.points('seedcord.rest.rate_limited');
        expect(rateLimited.map((point) => point.attributes)).toEqual([
            { 'discord.rest.route': '/channels/:id/rate-limited' }
        ]);
    });

    it("doesn't count a request after dispose", async () => {
        await using discord = await startFakeDiscord();
        await using metrics = testMeter();
        const rest = new REST({ api: discord.url, retries: 0 }).setToken('test-token');

        const counter = countRestRequests(metrics.meter, rest);
        await rest.get(`/channels/${CHANNEL}`);
        counter[Symbol.dispose]();
        await rest.get(`/channels/${CHANNEL}`);

        expect(await metrics.firstValue()).toBe(1);
    });
});
