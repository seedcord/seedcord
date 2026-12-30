import { SeedcordErrorCode } from '@seedcord/gateway';
import { test } from '@seedcord/testing';
import { GuildScheduledEventStatus, RESTJSONErrorCodes, Routes } from 'discord.js';
import { expect, vi } from 'vitest';

import type { RouteCall } from '@seedcord/testing';

test("a test's own route gets everything that the bot sent", async ({ guild, core, discord }) => {
    const seen: object[] = [];
    discord.route('DELETE', '/guilds/:guild/things/:thing', ({ method, params, query, reason }) => {
        seen.push({ method, params, limit: query.get('limit'), reason });
        return {};
    });

    await core.rest.delete(`/guilds/${guild.id}/things/a%20b`, {
        query: new URLSearchParams({ limit: '5' }),
        reason: 'too old'
    });

    expect(seen).toEqual([
        { method: 'DELETE', params: { guild: guild.id, thing: 'a b' }, limit: '5', reason: 'too old' }
    ]);
});

test("a test's own route gets the files that the bot uploads", async ({ guild, core, discord }) => {
    const seen: string[] = [];
    discord.route('POST', Routes.channelMessages(':channel'), async ({ files, next }) => {
        for (const file of files) seen.push(`${file.name}: ${await file.text()}`);
        return next();
    });
    await core.rest.post(Routes.channelMessages(guild.general.id), {
        files: [{ name: 'ticket.txt', data: 'hello' }]
    });
    expect(seen).toEqual(['ticket.txt: hello']);
});

test("a test's own route can use @me with a path from Routes", async ({ guild, core, discord }) => {
    discord.route('PATCH', Routes.guildMember(':guild', '@me'), () => ({ nick: 'from the test' }));
    const answer = await core.rest.patch(Routes.guildMember(guild.id, '@me'), { body: { nick: 'Bot' } });
    expect(answer).toEqual({ nick: 'from the test' });
});

test("the error for a route that the fake doesn't have shows how to answer it", async ({ guild, core, discord }) => {
    const path = Routes.guildScheduledEvent(guild.id, guild.general.id);
    await expect(core.rest.get(path)).rejects.toThrow("'/guilds/:guild/scheduled-events/:event'");
    discord.expectError(SeedcordErrorCode.TestingRouteUnknown);
});

test("the bot doesn't have to call a route that Discord has", ({ discord }) => {
    discord.route('GET', Routes.skus(':app'), () => []);
    discord.route('POST', Routes.oauth2TokenExchange(), () => ({}));
    discord.route('DELETE', '/guilds/:server/bans/:user', () => ({}));
});

test("a route that doesn't return an answer is an error", async ({ guild, core, discord }) => {
    const spy = vi.fn();
    discord.route('POST', Routes.channelMessages(':channel'), spy);
    const sending = core.rest.post(Routes.channelMessages(guild.general.id), { body: { content: 'hi' } });
    await expect(sending).rejects.toThrow('next()');
    discord.expectError("didn't return an answer");
});

test("a route can't return the status or the code of an error as its body", async ({ guild, core, discord }) => {
    const path = Routes.channel(guild.general.id);
    for (const body of [
        500,
        { status: 503 },
        { code: RESTJSONErrorCodes.MissingPermissions, message: 'Missing Permissions' }
    ]) {
        discord.route('GET', '/channels/:channel', () => body);
        await expect(core.rest.get(path)).rejects.toThrow('new Response(null, { status: 500 })');
        discord.expectError('as the body');
    }

    const event = { status: GuildScheduledEventStatus.Active };
    discord.route('GET', '/channels/:channel', () => event);
    expect(await core.rest.get(path)).toEqual(event);
});

test('next() returns the answer of the fake, also when it is empty', async ({ guild, core, discord }) => {
    const statuses: number[] = [];
    const watch = async ({ next }: RouteCall): Promise<Response> => {
        const answer = await next();
        statuses.push(answer.status);
        return answer;
    };
    discord.route('POST', Routes.channelMessages(':channel'), watch);
    discord.route('PUT', Routes.guildBan(':guild', ':user'), watch);
    guild.bot.grant('BanMembers');
    await core.rest.post(Routes.channelMessages(guild.general.id), { body: { content: 'hi' } });
    await core.rest.put(Routes.guildBan(guild.id, guild.member('spammer').id), { body: {} });
    expect(statuses).toEqual([200, 204]);
    expect(guild.bans).toHaveLength(1);
});

test('a path with a query in it is an error', ({ discord }) => {
    const add = (): void => discord.route('GET', '/channels/:channel/messages?limit=1', () => []);
    expect(add).toThrow('/channels/:channel/messages?limit=1');
});

test("a webhook's token isn't in the error for a route that the fake doesn't have", async ({ core, discord }) => {
    await expect(core.rest.post('/webhooks/145526763223515545/s3cret/slack')).rejects.toThrow(
        "'/webhooks/:webhook/:token/slack'"
    );
    discord.expectError(SeedcordErrorCode.TestingRouteUnknown);
});

test("the error for a status from a test's own route shows the route", async ({ guild, core, discord }) => {
    const channel = Routes.channel(guild.general.id);
    const fail = (): Response => new Response(null, { status: 503 });
    discord.route('GET', '/channels/:channel', fail);
    await expect(core.rest.get(channel)).rejects.toThrow(/503.*discord\.route\(\).*GET \/channels\/:channel/);

    discord.route('PUT', '/channels/:channel/messages/:message/reactions/👍/@me', fail);
    const reaction = Routes.channelMessageOwnReaction(guild.general.id, '1', encodeURIComponent('👍'));
    await expect(core.rest.put(reaction)).rejects.toThrow(/503.*reactions\/%F0%9F%91%8D/);
});

test("a test's own route can fail once and then let the fake answer", async ({ guild, core, discord }) => {
    let calls = 0;
    discord.route('POST', Routes.channelMessages(':channel'), ({ next }) => {
        calls += 1;
        return calls === 1 ? new Response(null, { status: 503 }) : next();
    });

    await core.rest.post(Routes.channelMessages(guild.general.id), { body: { content: 'hi' } });

    expect(calls).toBe(2);
    expect(guild.general.messages.map(({ text }) => text)).toEqual(['hi']);
});
