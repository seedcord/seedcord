import { test } from '@seedcord/testing';
import { beforeAll, beforeEach, expect, test as outside, vi } from 'vitest';

const failures: (string | undefined)[] = [];

beforeAll(() => {
    // the kit calls this once in each test's setup, after it fakes the clock
    vi.spyOn(crypto.subtle, 'generateKey').mockRejectedValueOnce(new Error('the setup failed'));
});

// Vitest removes the errors of a test.fails() after these hooks
beforeEach(({ onTestFailed }) => {
    onTestFailed(({ task }) => void failures.push(task.result?.errors?.map(({ message }) => message).join('\n')));
});

test.fails("a test fails when the bot can't start", ({ discord }) => {
    expect(discord).toBeDefined();
});

test.fails("a request that the fake can't answer fails a test that never starts the bot", async ({ discord }) => {
    expect(discord).toBeDefined();
    await fetch('https://discord.com/api/v10/guilds/1/vanity-url').catch(() => undefined);
});

test.fails('a route with a typo fails the test because the bot never calls it', ({ discord }) => {
    // Discord uses PUT for a ban
    discord.route('POST', '/guilds/:guild/bans/:user', () => new Response(null, { status: 503 }));
});

test.fails('a path with a word in place of an id also fails the test', ({ discord }) => {
    // Discord's /guilds/:guild_id has the same number of parts as this path
    discord.route('GET', '/guilds/vanity-url', () => ({}));
});

test.fails("a path copied from Discord's docs also fails the test", ({ discord }) => {
    discord.route('GET', '/invites/{invite.code}', () => new Response(null, { status: 503 }));
});

test.fails('a test that forgets an await fails even when its checks pass', ({ guild }) => {
    const alice = guild.member('alice');
    void alice.send('hi');
    expect(guild.general.messages).toEqual([]);
});

test.fails('a forgotten await on an event fails the test too', ({ guild }) => {
    void guild.join('bob');
});

test.fails("a forEach() with an async function fails the test because it doesn't wait", ({ guild }) => {
    const alice = guild.member('alice');
    // eslint-disable-next-line @typescript-eslint/no-misused-promises -- this mistake is what the test is about
    ['hi', 'hello'].forEach(async (text) => void (await alice.send(text)));
    expect(alice.name).toBe('alice');
});

test.fails('a forgotten await on Promise.all() fails the test too', ({ guild }) => {
    void Promise.all([guild.member('alice').send('hi'), guild.member('bob').send('hi')]);
});

test.fails("a test that fails before its await only gets that check's error", ({ guild }) => {
    void guild.member('alice').send('hi');
    expect(guild.name).toBe('another name');
});

// only one seedcord bot can run in a process
test.concurrent.fails('a concurrent test gets an error', ({ discord }) => {
    expect(discord).toBeDefined();
});

outside('and the next test has the real clock again', () => {
    expect(failures).toEqual([
        'the setup failed',
        expect.stringContaining('/guilds/1/vanity-url'),
        expect.stringContaining('POST /guilds/:guild/bans/:user'),
        expect.stringContaining('GET /guilds/vanity-url'),
        expect.stringContaining('GET /invites/{invite.code}'),
        expect.stringMatching(/didn't wait for .*alice\.send\(\)/),
        expect.stringMatching(/didn't wait for .*guild\.join\(\)/),
        expect.stringMatching(/didn't wait for .*alice\.send\(\)/),
        expect.stringMatching(/didn't wait for .*alice\.send\(\)/),
        expect.not.stringContaining("didn't wait"),
        expect.stringContaining('Take concurrent off')
    ]);
    expect(vi.isFakeTimers()).toBe(false);
});
