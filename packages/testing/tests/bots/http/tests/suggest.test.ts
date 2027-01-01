import { Fault, WebhookEvents } from '@seedcord/http';
import { test } from '@seedcord/testing';
import { ApplicationIntegrationType, ButtonStyle, ChannelType, ComponentType, Routes } from 'discord-api-types/v10';
import { expect } from 'vitest';

import { STAFF_SERVER } from '../src/plugins/WebPages';

test('opens a forum post for a suggestion', async ({ guild }) => {
    const forum = guild.channel('suggestions', { type: ChannelType.GuildForum });
    const alice = guild.member('alice');

    const answer = await alice.slash('suggest', { idea: 'More frogs' });

    const [post] = forum.threads;
    expect(post?.name).toBe('More frogs');
    expect(post?.messages.map(({ text }) => text)).toEqual([`Suggested by ${alice.mention}`]);
    expect(answer.text).toBe(`Posted in ${post?.mention ?? ''}`);
});

test('answers in private when nobody made a forum', async ({ guild }) => {
    const answer = await guild.member('alice').slash('suggest', { idea: 'More frogs' });

    expect(answer.text).toBe('Ask an admin to make a forum for suggestions.');
    expect(answer.ephemeral).toBe(true);
    expect(answer.followUps).toEqual([]);
    expect(guild.general.messages).toEqual([]);
});

test('a command for one server only shows up there', async ({ guild, discord }) => {
    const staff = discord.guild('Staff', { id: STAFF_SERVER });
    const answer = await staff.member('mod').slash('pages');
    expect(answer.text).toContain('/app/echo');
    await expect(guild.member('alice').slash('pages')).rejects.toThrow(/only has .*pages.* in Staff/);
});

test('a test can use the server of a command after the bot started', async ({ discord }) => {
    await discord.start();
    const staff = discord.guild('Staff', { id: STAFF_SERVER });
    const answer = await staff.member('mod').slash('pages');
    expect(answer.text).toContain('/app/echo');
});

test('a Fault is an error in the test because seedcord reports it', async ({ guild, discord }) => {
    guild.channel('suggestions', { type: ChannelType.GuildForum });
    const broken = { code: 0, message: 'the forum is on fire' };
    discord.route('POST', '/channels/:channel/threads', () => Response.json(broken, { status: 400 }));

    const answer = await guild.member('alice').slash('suggest', { idea: 'More frogs' });

    expect(answer.text).toContain('Something went wrong');
    expect(discord.expectError(Fault).cause).toMatchObject({ message: broken.message });
});

test('the bot can answer a click on an old button itself', async ({ guild, core }) => {
    const button = { type: ComponentType.Button, custom_id: 'old', label: 'Old button', style: ButtonStyle.Primary };
    const row = { type: ComponentType.ActionRow, components: [button] };
    await core.rest.post(Routes.channelMessages(guild.general.id), { body: { components: [row] } });
    const [panel] = guild.general.messages;
    if (!panel) throw new Error("the bot didn't post the button");

    const answer = await guild.member('alice').click(panel, 'Old button');

    expect(answer.text).toBe('This button is too old.');
});

test('posts through a webhook when someone installs the bot', async ({ discord }) => {
    const other = await discord.join('Other', { permissions: ['ManageWebhooks'] });

    const today = new Date().toISOString().slice(0, 10);
    const thanks = `${today}: thanks for adding me, ${other.owner.name}!`;
    expect(other.general.messages.map(({ text }) => text)).toEqual([thanks]);
    expect(other.general.messages[0]?.author.name).toBe('News');

    await other.bot.leave();
    await discord.join(other, { permissions: ['ManageWebhooks'] });
    expect(other.general.messages.map(({ text }) => text)).toEqual([thanks, thanks]);
});

test('the bot gets every webhook event, even two equal ones at the same time', async ({ discord, guild }) => {
    guild.bot.grant('ManageWebhooks');
    const authorized = {
        integration_type: ApplicationIntegrationType.GuildInstall,
        scopes: [],
        user: guild.member('alice').account,
        guild: guild.data
    };
    const send = (): Promise<void> => discord.webhookEvent(WebhookEvents.ApplicationAuthorized, authorized);
    await Promise.all([send(), send()]);

    expect(guild.general.messages).toHaveLength(2);
    expect(guild.general.messages.at(-1)?.text).toContain('thanks for adding me, alice');
});
