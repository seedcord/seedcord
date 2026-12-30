import { test } from '@seedcord/testing';
import { Events } from 'discord.js';
import { expect } from 'vitest';

import type { TestCore, TestGuild } from '@seedcord/testing';
import type { Message } from 'discord.js';

async function sendPage(core: TestCore, guild: TestGuild): Promise<Message> {
    const channel = await core.bot.client.channels.fetch(guild.general.id);
    if (!channel?.isSendable()) throw new Error("the bot can't send to #general");
    return channel.send('Page 1');
}

test('the bot can delete a message with a click collector', async ({ guild, core }) => {
    const page = await sendPage(core, guild);
    page.createMessageComponentCollector();
    await page.delete();
    expect(guild.general.messages).toEqual([]);
});

test('a handler for deleted messages needs an intent', async ({ guild, core, discord }) => {
    core.bot.client.on(Events.MessageDelete, () => undefined);
    const page = await sendPage(core, guild);
    await page.delete();
    discord.expectError(/handler for messageDelete.*GuildMessages/);
});

test('the bot gets its own member updates', async ({ guild, core }) => {
    const heard: string[] = [];
    core.bot.client.on(Events.GuildMemberUpdate, (_before, { user }) => heard.push(user.username));
    await guild.bot.addRole(guild.role('muted'));
    expect(heard).toEqual([guild.bot.name]);
});

test('a handler for updates of other members needs an intent', async ({ guild, core, discord }) => {
    core.bot.client.on(Events.GuildMemberUpdate, () => undefined);
    await guild.member('alice').addRole(guild.role('muted'));
    discord.expectError(/handler for guildMemberUpdate.*GuildMembers/);
});

test("the bot can't fetch the whole member list", async ({ guild, core, discord }) => {
    const server = await core.bot.client.guilds.fetch(guild.id);
    const members = await server.members.fetch();
    expect(members.size).toBe(0);
    discord.expectError(/whole member list.*GuildMembers/);
});
