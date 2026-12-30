import { SeedcordErrorCode } from '@seedcord/gateway';
import { test } from '@seedcord/testing';
import { ChannelType, Events, Locale, Routes } from 'discord.js';
import { describe, expect } from 'vitest';

test('the bot hears about a role that someone gives or takes', async ({ guild, core }) => {
    const heard: string[][] = [];
    core.bot.client.on(Events.GuildMemberUpdate, (_before, { roles }) => {
        heard.push(roles.cache.filter(({ id }) => id !== guild.id).map(({ name }) => name));
    });
    const booster = guild.role('booster');
    const alice = guild.member('alice');
    await alice.send('hi');

    await alice.addRole(booster);
    expect(alice.roles).toEqual([booster]);
    await alice.removeRole(booster);
    expect(alice.roles).toEqual([]);

    expect(heard).toEqual([['booster'], []]);
});

test("the test finds the same roles as the bot, with the one for a member's own permissions", async ({
    guild,
    core
}) => {
    const vip = guild.role('vip');
    const mod = guild.member('mod', { roles: [vip], permissions: ['BanMembers'] });
    expect(mod.roles.map(({ name }) => name)).toEqual(['vip', "mod's permissions"]);

    const server = await core.bot.client.guilds.fetch(guild.id);
    const fetched = await server.roles.fetch();
    expect(guild.roles.map(({ name }) => name).toSorted()).toEqual(fetched.map(({ name }) => name).toSorted());
});

test('members use the next channel with messages after someone deletes the first one', async ({ guild }) => {
    const alice = guild.member('alice', { permissions: ['ManageChannels'] });
    const deleted = guild.general;
    const lost = await alice.send('one');
    guild.channel('Staff', { type: ChannelType.GuildCategory });
    const help = guild.channel('help');

    await alice.rest.delete(Routes.channel(deleted.id));
    await alice.send('two');

    expect(lost.deleted).toBe(true);
    expect(help.messages.map(({ text }) => text)).toEqual(['two']);
    await expect(alice.in(deleted).send('three')).rejects.toThrow('Someone deleted #general');
});

test("a test can't read or change someone's roles after they leave", async ({ guild }) => {
    const alice = guild.member('alice');
    await alice.leave();
    const left = expect.objectContaining({
        code: SeedcordErrorCode.TestingSetupInvalid,
        message: expect.stringContaining("alice isn't in Test Server") as string
    }) as Error;
    expect(() => alice.roles).toThrow(left);
    expect(() => alice.grant('BanMembers')).toThrow(left);
    await expect(alice.leave()).rejects.toThrow(left);
});

test('someone who joins again only has the permissions from the second time', async ({ guild, core }) => {
    const mod = guild.member('mod', { permissions: ['BanMembers'] });
    const botCanSee = async (): Promise<unknown> => {
        const member = await core.bot.client.guilds.cache.get(guild.id)?.members.fetch({ user: mod.id, force: true });
        return [member?.permissions.has('BanMembers'), member?.permissions.has('KickMembers')];
    };
    await expect(botCanSee()).resolves.toEqual([true, false]);

    await mod.leave();
    const onJoin: boolean[] = [];
    core.bot.client.on(Events.GuildMemberAdd, ({ permissions }) => onJoin.push(permissions.has('KickMembers')));
    await guild.join('mod', { permissions: ['KickMembers'] });

    expect(onJoin).toEqual([true]);
    await expect(botCanSee()).resolves.toEqual([false, true]);
});

test('the bot finds a member by the start of their name, whatever its case', async ({ guild, core }) => {
    const alice = guild.member('Alice', { nickname: 'Queen' });
    const server = core.bot.client.guilds.cache.get(guild.id);
    for (const query of ['ali', 'ALICE', 'que']) {
        const found = await server?.members.fetch({ query, limit: 1 });
        expect(found?.firstKey(), query).toBe(alice.id);
    }
});

test("the bot can find its own role with discord.js's botRole", ({ guild, core }) => {
    const server = core.bot.client.guilds.cache.get(guild.id);
    expect(server?.roles.botRoleFor(guild.bot.id)?.name).toBe(guild.bot.name);
});

test('the bot can tell which invite someone used', async ({ guild, core }) => {
    guild.bot.grant('ManageGuild', 'CreateInstantInvite');
    const server = core.bot.client.guilds.cache.get(guild.id);
    const invite = await server?.invites.create(guild.general.id, { maxUses: 2 });
    const code = invite?.code ?? '';
    const uses = async (): Promise<unknown> => {
        const invites = await server?.invites.fetch();
        return invites?.map((found) => found.uses);
    };

    await guild.join('alice');
    await expect(uses()).resolves.toEqual([0]);
    await guild.join('bob', { invite: code });
    await expect(uses()).resolves.toEqual([1]);

    const seen = await guild.owner.rest.get(Routes.invite(code));
    expect(seen).toMatchObject({ inviter: { id: guild.bot.id } });

    await guild.join('carol', { invite: code });
    await expect(uses()).resolves.toEqual([]);
    await expect(guild.join('dave', { invite: code })).rejects.toThrow(code);
    expect(guild.members.map(({ name }) => name)).not.toContain('dave');
});

test('an invite stops working when it expires', async ({ discord, guild, core }) => {
    guild.bot.grant('CreateInstantInvite');
    const invite = await core.bot.client.guilds.cache.get(guild.id)?.invites.create(guild.general.id, { maxAge: 60 });
    await discord.advance(60 * 1000);
    await expect(guild.join('alice', { invite: invite?.code ?? '' })).rejects.toThrow('expired');
});

test("the error shows that Discord doesn't allow a timeout for an admin", async ({ guild, discord, core }) => {
    guild.bot.grant('ModerateMembers');
    const { id } = guild.member('admin', { permissions: ['Administrator'] });
    const admin = await core.bot.client.guilds.cache.get(guild.id)?.members.fetch(id);

    await expect(admin?.timeout(60 * 1000)).rejects.toThrow('Missing Permissions');
    discord.expectError('admin');
});

test('the bot can time out a member with discord.js', async ({ guild, core }) => {
    guild.bot.grant('ModerateMembers');
    const { id } = guild.member('alice');
    const alice = await core.bot.client.guilds.cache.get(guild.id)?.members.fetch(id);

    await alice?.timeout(60 * 1000);
    expect(alice?.isCommunicationDisabled()).toBe(true);
    await alice?.timeout(null);
    expect(alice?.isCommunicationDisabled()).toBe(false);
});

test("the server's system channel is #general", ({ guild, core }) => {
    expect(core.bot.client.guilds.cache.get(guild.id)?.systemChannel?.id).toBe(guild.general.id);
});

test("the bot doesn't get an event for a message from before it started", async ({ guild, core }) => {
    const received: string[] = [];
    core.bot.client.on(Events.MessageCreate, ({ content }) => received.push(content));
    const alice = guild.member('alice');

    await alice.send('new');
    const old = guild.general.message(alice, 'old', { id: '1100000000000000200' });

    expect(received).toEqual(['new']);
    expect(guild.general.messages.map(({ text }) => text)).toEqual(['old', 'new']);
    const channel = await core.bot.client.channels.fetch(guild.general.id);
    const fetched = channel?.isTextBased() && (await channel.messages.fetch(old.id));
    expect(fetched).toMatchObject({ content: 'old', author: { username: 'alice' } });
});

test('the bot gets a direct message from anyone', async ({ guild, core, discord }) => {
    const received: string[] = [];
    core.bot.client.on(Events.MessageCreate, ({ content, author }) => received.push(`${author.username}: ${content}`));
    const alice = guild.member('alice');

    await alice.in(alice.dm).send('hi');
    await discord.user('zed').send('hello');

    expect(received).toEqual(['alice: hi', 'zed: hello']);
});

test('an old message has to be one that Discord accepts', ({ guild }) => {
    const add = (): unknown => guild.general.message(guild.bot, { embeds: [{ title: 'a'.repeat(257) }] });
    expect(add).toThrow(expect.objectContaining({ code: SeedcordErrorCode.TestingSetupInvalid }));
    expect(add).toThrow(/embeds\.0\.title.*256/);
});

test('a person can only leave the text empty when they add a file', async ({ guild }) => {
    const alice = guild.member('alice');
    const empty = expect.objectContaining({ code: SeedcordErrorCode.TestingSetupInvalid }) as Error;

    const sent = await alice.send('', { files: [new File(['hi'], 'hi.txt')] });
    await alice.edit(sent, '');
    await expect(alice.send('')).rejects.toThrow(empty);
    await expect(alice.edit(await alice.send('hi'), '')).rejects.toThrow(empty);
});

test('a member can only get a role from their own server', async ({ guild, discord }) => {
    const other = discord.guild('Other').role('vip');
    const alice = guild.member('alice');
    await expect(alice.addRole(other)).rejects.toThrow('vip');
    await expect(alice.removeRole(other)).rejects.toThrow('vip');
    expect(() => guild.member('bob', { roles: [other] })).toThrow('vip');
    expect(guild.members.map(({ name }) => name)).not.toContain('bob');
});

test('nobody can get @everyone or the same role twice', async ({ guild }) => {
    const vip = guild.role('vip');
    const alice = guild.member('alice', { roles: [vip, vip] });
    expect(alice.data.roles).toEqual([vip.id]);
    await expect(alice.addRole(guild.everyone)).rejects.toThrow('@everyone');
    expect(() => guild.member('bob', { roles: [guild.everyone] })).toThrow('@everyone');
});

test("a deleted role can't get permissions", async ({ guild }) => {
    const vip = guild.role('vip');
    await guild.owner.rest.delete(Routes.guildRole(guild.id, vip.id));
    expect(() => vip.grant('BanMembers')).toThrow('vip');
});

test('the bot gets the language of the member and of the server', async ({ guild, core }) => {
    const languages: string[] = [];
    core.bot.client.on(Events.InteractionCreate, ({ locale, guildLocale }) =>
        languages.push(locale, guildLocale ?? '')
    );
    await guild.owner.rest.patch(Routes.guild(guild.id), { body: { preferred_locale: Locale.French } });
    const mod = guild.member('mod', { locale: 'de', permissions: ['BanMembers'] });

    await mod.slash('ban', { target: guild.member('spammer') });

    expect(languages).toEqual(['de', 'fr']);
});

describe('a forum post by a member', () => {
    test('reaches the bot with its tags and its first message', async ({ guild, core }) => {
        const forum = guild.channel('help', { type: ChannelType.GuildForum, tags: ['question', 'solved'] });
        const heard: string[] = [];
        core.bot.client.on(Events.ThreadCreate, ({ name }) => heard.push(name));
        core.bot.client.on(Events.MessageCreate, ({ content }) => heard.push(content));
        const alice = guild.member('alice');

        const post = await alice.in(forum).post('My bot is down', 'It says hi and quits.', { tags: ['question'] });
        await alice.in(post).send('Anyone?');

        expect(heard).toEqual(['My bot is down', 'It says hi and quits.', 'Anyone?']);
        expect(forum.threads).toEqual([post]);
        expect(post.tags).toEqual(['question']);
        expect(post.parent).toBe(forum);
        expect(post.messages.map(({ text }) => text)).toEqual(['It says hi and quits.', 'Anyone?']);
    });

    test('needs a forum and a tag that the forum has', async ({ guild }) => {
        const alice = guild.member('alice');
        await expect(alice.post('Help', 'please')).rejects.toThrow("isn't a forum");
        const forum = guild.channel('help', { type: ChannelType.GuildForum });
        await expect(alice.in(forum).post('Help', 'please', { tags: ['nope'] })).rejects.toThrow('nope');
    });
});

test("the bot can download a member's avatar", async ({ guild, core }) => {
    const alice = await core.bot.client.users.fetch(guild.member('alice').id);
    const picture = await fetch(alice.displayAvatarURL());
    expect(picture.headers.get('content-type')).toBe('image/png');
});

test('the bot gets one last event when someone removes it from the server', async ({ guild, core }) => {
    const heard: string[] = [];
    core.bot.client.on(Events.GuildDelete, ({ name }) => heard.push(name));
    core.bot.client.on(Events.MessageCreate, ({ content }) => heard.push(content));

    await guild.bot.leave();
    await guild.member('alice').send('is the bot gone?');

    expect(heard).toEqual(['Test Server']);
    const mod = guild.member('mod', { permissions: ['BanMembers'] });
    await expect(mod.slash('ban', { target: guild.member('spammer') })).rejects.toThrow("The bot isn't in Test Server");
});
