import { test } from '@seedcord/testing';
import { expect } from 'vitest';

const EIGHT_DAYS_MS = 8 * 24 * 60 * 60 * 1000;

test('logs in with Discord and lists the servers of the user', async ({ guild, discord }) => {
    const alice = guild.member('alice');
    discord.guild('Without Alice');

    const link = await alice.slash('servers');
    const page = await alice.visit(link.text);
    expect(await page.text()).toContain('You are logged in');
    const servers = await alice.slash('servers');
    expect(servers.text).toBe('Test Server');

    // Discord's access tokens last a week
    await discord.advance(EIGHT_DAYS_MS);
    const later = await alice.slash('servers');
    expect(later.text).toBe('Test Server');
});

test('a route for the login page can cancel the login', async ({ guild, discord }) => {
    discord.route('GET', '/oauth2/authorize', ({ query }) => {
        const back = new URL(query.get('redirect_uri') ?? '');
        back.searchParams.set('error', 'access_denied');
        back.searchParams.set('state', query.get('state') ?? '');
        back.searchParams.set('iss', 'https://discord.com');
        return Response.redirect(back);
    });
    const alice = guild.member('alice');
    const link = await alice.slash('servers');

    const page = await alice.visit(link.text);

    expect(await page.text()).toContain('The login was cancelled');
});

test('a refused token request is an error that shows the reason', async ({ guild, discord }) => {
    await discord.start();
    const body = new URLSearchParams({ client_id: guild.bot.id, client_secret: 'wrong' });
    const refused = await fetch('https://discord.com/api/v10/oauth2/token', { method: 'POST', body });
    expect(refused.status).toBe(401);
    expect(await refused.json()).toEqual({ error: 'invalid_client' });
    discord.expectError('client secret');
});

test("visit() doesn't open another website", async ({ guild }) => {
    await expect(guild.member('alice').visit('https://example.com/pricing')).rejects.toThrow('on another website');
});

// a slow server list makes the reply late because ServersHandler doesn't defer
test.for([
    { ms: 2500, isLate: false },
    { ms: 3500, isLate: true }
])('a handler that answers after $ms ms', async ({ ms, isLate }, { guild, discord }) => {
    const alice = guild.member('alice');
    const link = await alice.slash('servers');
    await alice.visit(link.text);
    discord.route('GET', '/users/@me/guilds', async ({ next }) => {
        await new Promise((resolve) => void setTimeout(resolve, ms));
        return next();
    });

    const running = alice.slash('servers');
    await discord.advance(ms);
    const servers = await running;

    if (isLate) discord.expectError('Discord only waits 3 seconds');
    else expect(servers.text).toBe('Test Server');
    expect(discord.errors).toEqual([]);
});
