import { test } from '@seedcord/testing';
import { ChannelType, Events, PermissionFlagsBits, RESTJSONErrorCodes, Routes } from 'discord.js';
import { describe, expect } from 'vitest';

import type { TestCore, TestGuild } from '@seedcord/testing';
import type { Guild, Role } from 'discord.js';

const DAY = 24 * 60 * 60 * 1000;

function cached({ bot }: TestCore, { id }: TestGuild): Guild {
    const guild = bot.client.guilds.cache.get(id);
    if (!guild) throw new Error("the bot isn't in the server");
    return guild;
}

describe('the order of roles', () => {
    const roleOf = (guild: Guild, { id }: { id: string }): Role => {
        const role = guild.roles.cache.get(id);
        if (!role) throw new Error("the bot didn't get the role");
        return role;
    };

    test('a role with an id from production is below the bot', ({ guild, core }) => {
        guild.bot.grant('ManageRoles');
        const level = guild.role('level 5', { id: '1100000000000000777' });
        expect(roleOf(cached(core, guild), level).editable).toBe(true);
    });

    test('each new role is below the last one, whatever their ids are', ({ guild, core }) => {
        const admin = guild.role('admin', { id: '1100000000000000902' });
        const helper = guild.role('helper', { id: '1100000000000000901' });
        const server = cached(core, guild);
        expect(roleOf(server, admin).comparePositionTo(roleOf(server, helper))).toBeGreaterThan(0);
    });
});

test("the bot's cache only has the bot itself in a new server, whenever the server was made", ({
    guild,
    core,
    discord
}) => {
    const late = discord.guild('Late');
    for (const server of [guild, late]) {
        expect([...cached(core, server).members.cache.keys()]).toEqual([server.bot.id]);
    }
});

test('the bot gets the member behind a mention', async ({ guild, core }) => {
    const seen: (string | undefined)[] = [];
    core.bot.client.on(Events.MessageCreate, ({ mentions }) => {
        seen.push(mentions.members?.first()?.user.username);
    });
    await guild.member('mod').send(`!kick ${guild.member('bob').mention}`);
    expect(seen).toEqual(['bob']);
});

describe('the age of an account', () => {
    test('is more than a week by default', async ({ guild, core }) => {
        const { joinedTimestamp, user } = await cached(core, guild).members.fetch(guild.member('veteran').id);
        expect(Date.now() - (joinedTimestamp ?? 0)).toBeGreaterThan(7 * DAY);
        expect(joinedTimestamp).toBeGreaterThan(user.createdTimestamp);
    });

    test('can be set, for a bot that looks at it when someone joins', async ({ guild, core }) => {
        const ages: number[] = [];
        core.bot.client.on(Events.GuildMemberAdd, ({ user, joinedTimestamp }) => {
            ages.push(Math.round(((joinedTimestamp ?? 0) - user.createdTimestamp) / DAY));
        });
        await guild.join('raider', { createdAt: new Date(Date.now() - 2 * DAY) });
        await guild.join('regular', { createdAt: new Date(Date.now() - 400 * DAY) });
        expect(ages).toEqual([2, 400]);
    });

    test('can be set together with the day a member joined', async ({ guild, core }) => {
        const joinedAt = new Date('2025-03-01T12:00:00Z');
        const { id } = guild.member('veteran', { joinedAt, createdAt: new Date('2024-01-01T00:00:00Z') });
        const veteran = await cached(core, guild).members.fetch(id);
        expect(veteran.joinedAt).toEqual(joinedAt);
        expect(veteran.user.createdAt).toEqual(new Date('2024-01-01T00:00:00Z'));
    });

    test("can't be set together with an id", ({ guild }) => {
        const add = (): unknown => guild.member('bob', { id: '1100000000000000300', createdAt: new Date() });
        expect(add).toThrow('createdAt');
    });
});

describe('someone who comes back', () => {
    test('is the same person', async ({ guild }) => {
        const bob = guild.member('bob');
        await bob.leave();
        const again = await guild.join('bob');
        expect(again).toBe(bob);
        expect(bob.inServer).toBe(true);
    });

    test('is the same person in another server', async ({ discord, guild }) => {
        const bob = guild.member('bob');
        const other = discord.guild('Other');
        const elsewhere = await other.join('bob', { roles: [other.role('vip')] });
        expect(elsewhere.id).toBe(bob.id);
        expect(bob.in(other.general).roles.map(({ name }) => name)).toEqual(['vip']);
        expect(discord.guild('Third').member('bob', { id: '1100000000000000301' }).id).not.toBe(bob.id);
        const fourth = discord.guild('Fourth');
        expect(() => fourth.member('bob', { createdAt: new Date() })).toThrow('createdAt');
        expect(() => fourth.member('bob', { bot: true })).toThrow('bot');
    });

    test("can't join while they're banned", async ({ guild, core }) => {
        guild.bot.grant('BanMembers');
        const bob = guild.member('bob');
        await cached(core, guild).bans.create(bob.id);
        await expect(guild.join('bob')).rejects.toThrow('banned');

        await cached(core, guild).bans.remove(bob.id);
        await guild.join('bob');
        expect(bob.inServer).toBe(true);
    });
});

test('only someone who can move members gets into a full voice channel', async ({ guild, core }) => {
    guild.bot.grant('ManageChannels');
    const room = guild.channel('Duo', { type: ChannelType.GuildVoice });
    await cached(core, guild).channels.edit(room.id, { userLimit: 1 });
    const alice = guild.member('alice');
    await alice.joinVoice(room);
    await alice.joinVoice(room);

    await expect(guild.member('bob').joinVoice(room)).rejects.toThrow('full');
    const mod = guild.member('mod', { permissions: ['MoveMembers'] });
    await mod.joinVoice(room);
    expect(mod.voiceChannel).toBe(room);
});

test('a user can only remove a reaction that they added', async ({ guild }) => {
    const panel = guild.general.message(guild.bot, 'React for a role');
    await guild.member('bob').react(panel, '🔴');
    await expect(guild.member('alice').unreact(panel, '🔴')).rejects.toThrow('🔴');
});

test('a user can react with a custom emoji', async ({ guild, core }) => {
    const party = guild.emoji('party');
    expect(cached(core, guild).emojis.cache.get(party.id)?.name).toBe('party');
    const alice = guild.member('alice');
    const message = await alice.send('hi');
    await alice.react(message, party);
    expect(message.data.reactions).toMatchObject([{ emoji: { id: party.id, name: 'party' } }]);
    await alice.unreact(message, party.mention);
    expect(message.data.reactions).toBeUndefined();
});

test('a second channel or role with the same name needs an id', ({ guild }) => {
    guild.channel('Mod Log');
    guild.role('vip');
    expect(() => guild.channel('mod-log')).toThrow('guild.channels.find');
    expect(() => guild.role('  vip  ')).toThrow('guild.roles.find');

    guild.channel('mod-log', { type: ChannelType.GuildVoice });
    const second = guild.role('vip', { id: '1100000000000000903' });
    expect(guild.roles).toContain(second);
});

test('spaces around a name are removed, like on Discord', ({ guild }) => {
    expect(guild.role('  vip  ').name).toBe('vip');
    expect(guild.channel('  Duo  ', { type: ChannelType.GuildVoice }).name).toBe('Duo');
    expect(guild.member('alice', { nickname: '  Ali  ' }).data.nick).toBe('Ali');
    expect(guild.member('bob', { nickname: '  ' }).data.nick).toBeNull();
});

test("a channel's own rules change what a member can do there", ({ guild }) => {
    const alice = guild.member('alice');
    const staff = guild.channel('staff');
    staff.deny(guild.everyone, 'SendMessages');
    expect(alice.can('SendMessages')).toBe(true);
    expect(alice.can(PermissionFlagsBits.SendMessages, staff)).toBe(false);
    expect(alice.in(staff).can('SendMessages')).toBe(false);
    expect(alice.in(staff).can('SendMessages', guild.general)).toBe(true);
});

test("a new channel or role takes any of Discord's own fields", ({ guild, core }) => {
    const room = guild.channel('Duo', {
        type: ChannelType.GuildVoice,
        data: { user_limit: 2, rtc_region: 'japan' }
    });
    const vip = guild.role('vip', { data: { color: 0xff_00_00, hoist: true, mentionable: true } });
    const server = cached(core, guild);
    expect(server.channels.cache.get(room.id)).toMatchObject({ userLimit: 2, rtcRegion: 'japan' });
    expect(server.roles.cache.get(vip.id)).toMatchObject({ color: 0xff_00_00, hoist: true, mentionable: true });
});

test("can() throws for a deleted channel and for a server that the member isn't in", async ({ discord, guild }) => {
    const alice = guild.member('alice');
    const staff = guild.channel('staff');
    expect(() => alice.can('ViewChannel', discord.guild('Other').general)).toThrow("alice isn't in Other");

    await guild.owner.rest.delete(Routes.channel(staff.id));
    expect(() => alice.can('ViewChannel', staff)).toThrow('Someone deleted #staff');
    await alice.leave();
    expect(() => alice.can('ViewChannel')).toThrow("alice isn't in Test Server");
});

test('joining another server waits until the bot has handled the event', async ({ discord, core }) => {
    core.bot.client.on(Events.GuildCreate, ({ systemChannel }) => void systemChannel?.send('Hello!'));
    const other = await discord.join('Other');
    expect(other.general.messages.map(({ text }) => text)).toEqual(['Hello!']);

    await expect(discord.join(other)).rejects.toThrow('already in Other');
    other.bot.grant('BanMembers');
    await other.bot.leave();
    expect(() => other.member(other.bot.name)).toThrow('discord.join()');
    await discord.join(other, { permissions: ['KickMembers'] });
    expect(other.general.messages).toHaveLength(2);
    expect(other.bot.can('KickMembers')).toBe(true);
    expect(other.bot.can('BanMembers')).toBe(false);

    await other.owner.rest.put(Routes.guildBan(other.id, other.bot.id), { body: {} });
    await expect(discord.join(other)).rejects.toThrow('banned from Other');
});

test('the same person can be in two servers', async ({ discord, guild }) => {
    const alice = guild.member('alice');
    const other = discord.guild('Other');
    expect(other.member(alice).id).toBe(alice.id);

    const zed = discord.user('zed');
    const joined = await other.join(zed);
    expect(joined.id).toBe(zed.id);
    expect(() => other.member(zed)).toThrow('already has a member named zed');
});

test("the bot can look up its app's owner, who can also be a member", async ({ discord, guild, core }) => {
    const app = await core.bot.client.application?.fetch();
    expect(app?.owner?.id).toBe(discord.appOwner.id);
    expect(guild.member(discord.appOwner).id).toBe(discord.appOwner.id);
    expect(guild.owner.id).not.toBe(discord.appOwner.id);
});

test('an old message gets its time from its id and sorts below newer ones', async ({ guild, core }) => {
    const alice = guild.member('alice');
    const sent = await alice.send('new');
    const { id } = guild.general.message(alice, 'old', { id: '1100000000000000200' });
    const channel = await cached(core, guild).channels.fetch(guild.general.id, { force: true });
    if (!channel?.isTextBased()) throw new Error('#general is a text channel');

    expect(channel.lastMessageId).toBe(sent.id);
    const old = await channel.messages.fetch(id);
    expect(old.createdTimestamp).toBe(Date.parse(guild.general.messages[0]?.data.timestamp ?? ''));
});

test("a message with a deleted message's id is a new message", async ({ guild }) => {
    const id = '1100000000000000201';
    const first = guild.general.message(guild.bot, 'first', { id });
    await guild.owner.delete(first);
    const second = guild.general.message(guild.bot, 'second', { id });
    expect(second.text).toBe('second');
    expect(guild.general.messages).toEqual([second]);
});

test('a person can edit a message to more than the 2000 characters that a bot can send', async ({ guild }) => {
    const alice = guild.member('alice');
    const message = await alice.send('short');
    await alice.edit(message, 'b'.repeat(3000));
    expect(message.text).toHaveLength(3000);
});

test('a test can read a message or a post that the bot deleted right away', async ({ guild, core }) => {
    guild.bot.grant('ManageMessages', 'ManageThreads');
    core.bot.client.on(Events.MessageCreate, (message) => {
        if (message.content === 'spam') void message.delete();
    });
    core.bot.client.on(Events.ThreadCreate, (thread) => void thread.delete());
    const alice = guild.member('alice');

    const sent = await alice.send('spam');
    expect(sent).toMatchObject({ text: 'spam', deleted: true });
    expect(guild.general.messages).toEqual([]);

    const forum = guild.channel('help', { type: ChannelType.GuildForum });
    const post = await alice.in(forum).post('Buy now', 'Cheap!');
    expect(post.name).toBe('Buy now');
    expect(forum.threads).toEqual([]);
});

test('the error for an unknown person shows where their id can come from', async ({ core, discord }) => {
    const { rest } = core.bot.client;
    const stranger = '1100000000000000999';
    await rest.post(Routes.userChannels(), { body: { recipient_id: stranger } }).catch(() => undefined);
    expect(discord.expectError(RESTJSONErrorCodes.InvalidRecipients).message).toContain('another test saved');
    await rest.put(Routes.guildBan(discord.guild('Other').id, stranger)).catch(() => undefined);
    expect(discord.expectError(RESTJSONErrorCodes.UnknownUser).message).toContain('another test saved');
});

describe('the error for a missing permission shows how to add it', () => {
    test('in the server', async ({ guild, core, discord }) => {
        await cached(core, guild)
            .bans.create(guild.member('spammer').id)
            .catch(() => undefined);
        const { message } = discord.expectError(RESTJSONErrorCodes.MissingPermissions);
        expect(message).toContain("guild.bot.grant('BanMembers')");
    });

    test.for(['ViewChannel', 'SendMessages'] as const)(
        'when a channel denies %s',
        async (permission, { guild, core, discord }) => {
            const staff = guild.channel('staff');
            staff.deny(guild.everyone, permission);
            await guild.member('alice').send('hi');
            const channel = cached(core, guild).channels.cache.get(staff.id);
            if (channel?.isSendable()) await channel.send('hi').catch(() => undefined);

            const { message } = discord.expectError(`${permission} in #staff`);
            expect(message).toContain(`channel.allow(guild.bot, '${permission}')`);
        }
    );
});
