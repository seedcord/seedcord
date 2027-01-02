import { Logger, SeedcordErrorCode } from '@seedcord/gateway';
import { test } from '@seedcord/testing';
import {
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    ChannelType,
    ComponentType,
    DiscordAPIError,
    MessageFlags,
    RESTJSONErrorCodes,
    Routes
} from 'discord.js';
import { describe, expect } from 'vitest';

import { setupError } from './setupError';

import type { TestDiscord, TestGuild, TestMember } from '@seedcord/testing';

describe('Discord refuses a person', () => {
    test.for([
        ['a forum', ChannelType.GuildForum],
        ['a category', ChannelType.GuildCategory]
    ] as const)('who sends a message or runs a command in %s', async ([, type], { guild }) => {
        const place = guild.channel('help', { type });
        const mod = guild.member('mod', { permissions: ['BanMembers'] }).in(place);

        await expect(mod.send('hi')).rejects.toThrow(setupError('non-text channel'));
        expect(() => place.message(mod, 'hi')).toThrow(setupError('non-text channel'));
        const banning = mod.slash('ban', { target: guild.member('spammer') });
        await expect(banning).rejects.toThrow(
            expect.objectContaining({ code: SeedcordErrorCode.TestingCommandHidden })
        );
    });

    test('whose message is empty or over a limit', async ({ guild }) => {
        const alice = guild.member('alice');
        const files = Array.from({ length: 11 }, (_, index) => new File(['a'], `${String(index)}.txt`));
        await expect(alice.send('hi', { files })).rejects.toThrow(setupError('10'));
        await expect(alice.send('  ')).rejects.toThrow(setupError('empty message'));
        await expect(alice.send('a'.repeat(4001))).rejects.toThrow(setupError('4000'));
        const forum = guild.channel('help', { type: ChannelType.GuildForum });
        await expect(alice.in(forum).post('a'.repeat(101), 'hi')).rejects.toThrow(setupError('100'));
        expect(forum.threads).toEqual([]);
    });

    test('who replies to a message in another channel', async ({ guild }) => {
        const alice = guild.member('alice');
        const sent = await alice.send('hi');
        const replying = alice.in(guild.channel('other')).send('hello', { replyTo: sent });
        await expect(replying).rejects.toThrow(setupError('message_reference'));
    });

    test('who adds a 21st reaction, or one that is not an emoji', async ({ guild }) => {
        const alice = guild.member('alice');
        const sent = await alice.send('hi');
        for (const text of ['nope', ':star:']) {
            await expect(alice.react(sent, text)).rejects.toThrow(setupError('Unknown Emoji'));
        }
        const twenty = '👍 👎 🎉 🔥 🚀 👀 ✅ ❌ 🐐 🍉 🍎 🍌 🍇 🍓 🍒 🍑 🍍 🥝 🍋 🍐'.split(' ');
        for (const emoji of twenty) await alice.react(sent, emoji);
        await expect(alice.react(sent, '🥥')).rejects.toThrow(setupError('20'));
    });

    test('who edits or deletes what someone else sent', async ({ guild }) => {
        const alice = guild.member('alice');
        const sent = await guild.member('bob').send('hi');
        await expect(alice.edit(sent, 'bye')).rejects.toThrow(setupError('another user'));
        await expect(alice.delete(sent)).rejects.toThrow(setupError('ManageMessages'));
    });
});

test('the error for someone in a timeout shows the timeout', async ({ guild }) => {
    const alice = guild.member('alice');
    const lounge = guild.channel('Lounge', { type: ChannelType.GuildVoice });
    await timeOut(guild, alice);

    await expect(alice.send('hi')).rejects.toThrow(setupError('timed out'));
    await expect(alice.joinVoice(lounge)).rejects.toThrow(setupError('timed out'));
    await expect(alice.slash('ban', { target: guild.member('spammer') })).rejects.toThrow('timed out');
});

test("a bot in a timeout can't use the permissions of its role", async ({ guild, core, discord }) => {
    guild.bot.grant('ManageChannels');
    const body = { name: 'ticket' };
    await core.rest.post(Routes.guildChannels(guild.id), { body });
    await timeOut(guild, guild.bot);

    await expect(core.rest.post(Routes.guildChannels(guild.id), { body })).rejects.toThrow('Missing Permissions');
    discord.expectError('timed out');
});

test("a test's own route only answers the bot", async ({ guild, discord }) => {
    discord.route('POST', '/channels/:channel/messages', () => new Response(null, { status: 503 }));
    const alice = guild.member('alice');
    await alice.send('one');
    await alice.rest.post(Routes.channelMessages(guild.general.id), { body: { content: 'two' } });
    expect(guild.general.messages.map(({ text }) => text)).toEqual(['one', 'two']);
});

test("a server can't have a role or a channel that Discord doesn't accept", ({ guild }) => {
    expect(() => guild.role('a'.repeat(101))).toThrow(setupError('100'));
    expect(() => guild.channel('')).toThrow(setupError('name'));
    expect(() => guild.channel('rules', { data: { topic: 'a'.repeat(1025) } })).toThrow(setupError('1024'));
    expect(() =>
        guild.role('duo', { data: { colors: { primary_color: 1, secondary_color: 2, tertiary_color: null } } })
    ).toThrow(setupError('boosted'));
    expect(() => guild.channel('rules', { parent: guild.general })).toThrow(setupError('parent_id'));
    expect(() => guild.channel('rules', { tags: ['question'] })).toThrow(setupError('forum'));
});

describe('the error for a request that Discord refuses', () => {
    const throwListOfErrors = (discord: TestDiscord) => (): Error => discord.expectError('another error');

    test('shows the action before it and a name for each id in the path', async ({ guild, discord }) => {
        const mod = guild.member('mod', { permissions: ['BanMembers'] });
        const spammer = guild.member('spammer');
        const prompt = await mod.slash('ban', { target: spammer });
        await mod.click(prompt, 'Confirm');

        const refused = `/bans/${spammer.id} (spammer) with 403`;
        expect(throwListOfErrors(discord)).toThrow(refused);
        expect(throwListOfErrors(discord)).toThrow('After /ban, Discord answered PUT');
        discord.expectError(RESTJSONErrorCodes.MissingPermissions);
    });

    test('shows who a direct message was for', async ({ guild, discord, core }) => {
        const alice = guild.member('alice');
        alice.closeDms();
        const body = { content: 'hi' };
        await expect(core.bot.client.rest.post(Routes.channelMessages(alice.dm.id), { body })).rejects.toThrow();
        expect(throwListOfErrors(discord)).toThrow(`${alice.dm.id} (the DM with alice)`);
        const refused = discord.expectError(DiscordAPIError);
        expect(refused).toMatchObject({ code: RESTJSONErrorCodes.CannotSendMessagesToThisUser });
    });

    test('shows the request when the bot crashes over a deleted channel', async ({ guild, discord, core }) => {
        const { client } = core.bot;
        const temp = guild.channel('temp');
        await guild.owner.rest.delete(Routes.channel(temp.id));
        await expect(client.channels.fetch(temp.id)).rejects.toThrow('Unknown Channel');
        expect(discord.errors).toEqual([]);

        const lost: unknown = await client.channels.fetch(temp.id).catch((error: unknown) => error);
        new Logger('Announcement').error('Failed to announce', lost);
        expect(throwListOfErrors(discord)).toThrow(`GET /channels/${temp.id} with 404, Unknown Channel`);
        discord.expectError(RESTJSONErrorCodes.UnknownChannel);
    });

    test('shows where the bot needs ManageChannels to move a channel', async ({ guild, discord, core }) => {
        const tickets = guild.channel('tickets', { type: ChannelType.GuildCategory });
        const move = (parent: string): Promise<unknown> =>
            core.bot.client.rest.patch(Routes.guildChannels(guild.id), {
                body: [{ id: guild.general.id, parent_id: parent }]
            });

        await expect(move(tickets.id)).rejects.toThrow('Missing Permissions');
        discord.expectError(/needs ManageChannels in #general\..*guild\.bot\.grant\('ManageChannels'\)/);
        guild.general.allow(guild.bot, 'ManageChannels');
        await expect(move(tickets.id)).rejects.toThrow('Missing Permissions');
        discord.expectError('needs ManageChannels in #tickets.');
    });

    test('tells you to fix a bot that took away its own permission', async ({ guild, discord, core }) => {
        guild.bot.grant('ManageRoles');
        const general = await core.bot.client.channels.fetch(guild.general.id);
        if (general?.type !== ChannelType.GuildText) throw new Error('general has to be a text channel');
        await general.permissionOverwrites.edit(guild.id, { SendMessages: false });

        await expect(general.send('This channel is locked.')).rejects.toThrow('Missing Permissions');
        discord.expectError(/needs SendMessages in #general\..*it locked itself out.*channel\.allow\(/);
    });

    test('asks for Connect if the bot cannot join the voice channel that it posts in', async ({
        guild,
        discord,
        core
    }) => {
        const lounge = guild.channel('lounge', { type: ChannelType.GuildVoice });
        guild.everyone.revoke('Connect');

        const body = { content: 'hi' };
        await expect(core.bot.client.rest.post(Routes.channelMessages(lounge.id), { body })).rejects.toThrow();
        discord.expectError(/needs Connect in #lounge\..*guild\.bot\.grant\('Connect'\)/);
    });

    test('explains that the old text is still in an edited message', async ({ guild, discord, core }) => {
        const sent = guild.general.message(guild.bot, 'Loading');
        const path = Routes.channelMessage(guild.general.id, sent.id);
        const body = {
            flags: MessageFlags.IsComponentsV2,
            components: [{ type: ComponentType.TextDisplay, content: 'Done' }]
        };
        await expect(core.bot.client.rest.patch(path, { body })).rejects.toThrow();
        expect(throwListOfErrors(discord)).toThrow('content: null');
        discord.expectError(RESTJSONErrorCodes.InvalidFormBodyOrContentType);

        await core.bot.client.rest.patch(path, { body: { ...body, content: null, embeds: [] } });
        expect(sent.text).toBe('Done');
    });
});

test("someone can use a message even when they can't see #general", async ({ guild }) => {
    const alice = guild.member('alice');
    const sent = await guild.member('bob').in(guild.channel('help')).send('hi');
    guild.general.deny(alice, 'ViewChannel');
    await alice.react(sent, '👍');
    expect(sent.data.reactions).toMatchObject([{ count: 1 }]);
});

test('a member can only join a voice channel of their own server', async ({ guild, discord }) => {
    const other = discord.guild('Other').channel('Lounge', { type: ChannelType.GuildVoice });
    await expect(guild.member('alice').joinVoice(other)).rejects.toThrow(setupError('Other'));
});

describe('permissions in a channel', () => {
    test("can't change on a thread or in direct messages", async ({ guild }) => {
        const alice = guild.member('alice');
        const forum = guild.channel('help', { type: ChannelType.GuildForum });
        const post = await alice.in(forum).post('My bot is down', 'It quits.');
        expect(() => post.deny(alice, 'SendMessagesInThreads')).toThrow(setupError('parent'));
        expect(() => alice.dm.deny(alice, 'SendMessages')).toThrow(setupError('DM channel'));
    });

    test("can't have a role or a member from another server", ({ guild, discord }) => {
        const other = discord.guild('Other');
        expect(() => guild.general.allow(other.role('vip'), 'SendMessages')).toThrow(setupError('vip'));
        expect(() => guild.general.allow(other.member('zed'), 'SendMessages')).toThrow(setupError('zed'));
    });
});

test("the error for a server that the test doesn't have shows how to add it", async ({ core, discord }) => {
    const path = Routes.guildChannels('1195232619718254999');
    await expect(core.rest.post(path, { body: { name: 'logs' } })).rejects.toThrow('Unknown Guild');
    discord.expectError("{ id: '1195232619718254999' }");
});

test("the error for a link button says that Discord doesn't tell the bot about the click", async ({ guild }) => {
    const docs = new ButtonBuilder().setLabel('Docs').setURL('https://seedcord.org').setStyle(ButtonStyle.Link);
    const row = new ActionRowBuilder<ButtonBuilder>({ components: [docs] });
    const panel = guild.general.message(guild.bot, { content: 'Read this', components: [row] });
    await expect(guild.member('alice').click(panel, 'Docs')).rejects.toThrow(/"Docs".*link.*visit\(url\)/);
});

test('a click picks the button that the bot gets when a link button has the same label', async ({ guild, discord }) => {
    const link = new ButtonBuilder().setLabel('Open').setURL('https://seedcord.org').setStyle(ButtonStyle.Link);
    const open = new ButtonBuilder().setLabel('Open').setCustomId('open').setStyle(ButtonStyle.Primary);
    const row = new ActionRowBuilder<ButtonBuilder>({ components: [link, open] });
    await guild.member('alice').click(guild.general.message(guild.bot, { components: [row] }), 'Open');
    discord.expectError(SeedcordErrorCode.TestingHandlerMissing);
});

async function timeOut(guild: TestGuild, member: TestMember): Promise<void> {
    const body = { communication_disabled_until: new Date(Date.now() + 60 * 1000).toISOString() };
    await guild.owner.rest.patch(Routes.guildMember(guild.id, member.id), { body });
}
