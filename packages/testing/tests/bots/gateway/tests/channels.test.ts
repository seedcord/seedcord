import { test } from '@seedcord/testing';
import { ChannelFlags, ChannelType, Events, RESTJSONErrorCodes } from 'discord.js';
import { describe, expect } from 'vitest';

import type { TestChannel, TestGuild } from '@seedcord/testing';

const API = 'https://discord.com/api/v10';

async function call(method: string, path: string, body: object): Promise<unknown> {
    const response = await fetch(`${API}${path}`, { method, body: JSON.stringify(body) });
    return response.json();
}

async function closedThread(guild: TestGuild, metadata: object): Promise<TestChannel> {
    guild.bot.grant('ManageThreads', 'CreatePublicThreads');
    await call('POST', `/channels/${guild.general.id}/threads`, { name: 'help', type: ChannelType.PublicThread });
    const [thread] = guild.general.threads;
    if (!thread) throw new Error('the bot did not start a thread');
    await guild.member('early').in(thread).send('first');
    await call('PATCH', `/channels/${thread.id}`, metadata);
    return thread;
}

test('the bot only hears messages in channels that it can see', async ({ guild, core }) => {
    const heard: string[] = [];
    core.bot.client.on(Events.MessageCreate, ({ content }) => heard.push(content));
    const secret = guild.channel('secret');
    secret.deny(guild.bot, 'ViewChannel');
    const alice = guild.member('alice');

    await alice.in(secret).send('psst');
    await alice.send('hello');

    expect(heard).toEqual(['hello']);
});

test('the bot only gets the details of a channel while it can see it', async ({ guild, core, discord }) => {
    const staff = guild.channel('staff', { type: ChannelType.GuildCategory });
    staff.deny(guild.everyone, 'ViewChannel');
    const modLog = guild.channel('mod-log', { parent: staff, data: { topic: 'every ban' } });
    const { cache } = core.bot.client.channels;

    expect(cache.get(staff.id)).toMatchObject({ name: '___hidden___' });
    expect(cache.get(modLog.id)).toMatchObject({ name: '___hidden___', topic: null, parentId: staff.id });
    expect(cache.get(modLog.id)?.flags?.has(ChannelFlags.ChannelObfuscated)).toBe(true);
    expect(modLog.name).toBe('mod-log');

    guild.bot.grant('ViewChannel');
    expect(cache.get(modLog.id)).toMatchObject({ name: '___hidden___' });

    modLog.allow(guild.bot, 'ViewChannel');
    expect(cache.get(staff.id)).toMatchObject({ name: 'staff' });
    expect(cache.get(modLog.id)).toMatchObject({ name: 'mod-log', topic: 'every ban' });

    modLog.deny(guild.bot, 'ViewChannel');
    expect(cache.get(modLog.id)).toMatchObject({ name: '___hidden___' });

    const restarted = await discord.restart();
    const { cache: afterRestart } = restarted.bot.client.channels;
    expect(afterRestart.get(modLog.id)).toMatchObject({ name: '___hidden___' });

    guild.bot.grant('Administrator');
    expect(afterRestart.get(modLog.id)).toMatchObject({ name: 'mod-log', topic: 'every ban' });
});

test('nobody can use a button in a channel that they cannot see', async ({ guild }) => {
    const mod = guild.member('mod', { permissions: ['BanMembers'] });
    const prompt = await mod.slash('ban', { target: guild.member('spammer') });
    guild.general.deny(mod, 'ViewChannel');

    await expect(mod.in(guild.channel('other')).click(prompt, 'Confirm')).rejects.toThrow('without ViewChannel');

    guild.bot.grant('CreatePrivateThreads');
    await call('POST', `/channels/${guild.general.id}/threads`, { name: 'ticket', type: ChannelType.PrivateThread });
    const [ticket = guild.general] = guild.general.threads;
    await expect(guild.member('alice').in(ticket).send('hello?')).rejects.toThrow("isn't in the private thread");
});

describe('a member', () => {
    test('cannot run a command or react in an archived thread', async ({ guild }) => {
        const thread = await closedThread(guild, { archived: true });
        const [first] = thread.messages;
        const mod = guild.member('mod', { permissions: ['BanMembers'] }).in(thread);

        await expect(mod.slash('ban', { target: guild.member('spammer') })).rejects.toThrow('archived');
        await expect(first && mod.react(first, '👍')).rejects.toThrow('archived');
    });

    test('cannot send a message in a locked thread', async ({ guild }) => {
        const thread = await closedThread(guild, { locked: true });
        await expect(guild.member('alice').in(thread).send('hello?')).rejects.toThrow('locked');
    });

    test('can turn off direct messages from the bot', async ({ guild, discord, core }) => {
        const alice = guild.member('alice');
        const dm = await core.bot.client.users.createDM(alice.id);
        await dm.send('one');

        alice.closeDms();

        await expect(dm.send('two')).rejects.toMatchObject({ code: RESTJSONErrorCodes.CannotSendMessagesToThisUser });
        discord.expectError(RESTJSONErrorCodes.CannotSendMessagesToThisUser);
        expect(alice.dm.messages.map(({ text }) => text)).toEqual(['one']);
    });
});
