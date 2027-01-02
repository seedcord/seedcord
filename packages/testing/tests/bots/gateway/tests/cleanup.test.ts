import { setTimeout as sleep } from 'node:timers/promises';

import { waitUntil } from '@seedcord/gateway';
import { test } from '@seedcord/testing';
import { ActionRowBuilder, Events } from 'discord.js';
import { beforeAll, beforeEach, expect, test as outside, vi } from 'vitest';

import { YesButton } from '../src/components/YesButton';

import type { TestCore } from '@seedcord/testing';
import type { ButtonBuilder, Message } from 'discord.js';

const MINUTE_MS = 60 * 1000;

const failures: (string | undefined)[] = [];

function afterPanel(core: TestCore, run: (panel: Message) => Promise<unknown>): void {
    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(new YesButton().component);
    core.bot.client.once(Events.MessageCreate, ({ channel }) => {
        if (channel.isSendable()) waitUntil(channel.send({ components: [row] }).then(run));
    });
}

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

// otherwise a test would pass for a bot that breaks after the wait
test.fails('a test that ends while a handler waits on a timer fails', async ({ guild }) => {
    await guild.member('mod').send('!giveaway');
    expect(guild.general.messages).toHaveLength(2);
});

test.fails('it also fails when that handler has a collector', async ({ guild, core }) => {
    core.bot.client.once(Events.MessageCreate, (message) => {
        message.createReactionCollector({ time: MINUTE_MS });
        waitUntil(sleep(MINUTE_MS));
    });
    await guild.member('alice').send('hi');
});

test.fails('it also fails when advance() only reaches a shorter timer of that handler', async ({
    guild,
    core,
    discord
}) => {
    afterPanel(core, async (panel) => {
        setTimeout(() => void panel.edit('30 seconds left'), MINUTE_MS / 2);
        await sleep(MINUTE_MS);
    });
    await guild.member('alice').send('hi');
    await discord.advance('30s');
    expect(guild.general.messages.at(-1)?.text).toBe('30 seconds left');
});

test.fails('it also fails when that handler starts to wait after a click', async ({ guild, core }) => {
    const alice = guild.member('alice');
    afterPanel(core, async (panel) => {
        const click = await panel.awaitMessageComponent();
        await click.reply('Saved');
        await sleep(MINUTE_MS);
    });
    await alice.send('hi');
    const panel = guild.general.messages.at(-1);
    if (!panel) throw new TypeError("the bot didn't send a panel");
    const answer = await alice.click(panel, 'Yes');
    expect(answer.text).toBe('Saved');
});

test.fails('it also fails when a new channel started that handler', async ({ guild, core }) => {
    core.bot.client.once(Events.ChannelCreate, () => waitUntil(sleep(MINUTE_MS)));
    expect(guild.channel('ticket').name).toBe('ticket');
    await guild.member('alice').send('hi');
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
        expect.stringMatching(/ended before that timer ran.*discord\.advance\(ms\)/),
        expect.stringContaining('ended before that timer ran'),
        expect.stringContaining('ended before that timer ran'),
        expect.stringContaining('ended before that timer ran'),
        expect.stringContaining('The bot was still working'),
        expect.not.stringContaining("didn't wait"),
        expect.stringContaining('Take concurrent off')
    ]);
    expect(vi.isFakeTimers()).toBe(false);
});
