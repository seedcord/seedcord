import { PublishDefault } from '@seedcord/core/internal';
import { SeedcordErrorCode, WebhookEvents } from '@seedcord/gateway';
import { test } from '@seedcord/testing';
import {
    ApplicationCommandOptionType,
    ApplicationCommandType,
    ChannelType,
    Events,
    MessageFlags,
    PermissionFlagsBits,
    RESTJSONErrorCodes,
    Routes
} from 'discord.js';
import { describe, expect, vi } from 'vitest';

import { setupError } from './setupError';

import type { PermissionName, TestReply } from '@seedcord/testing';

describe('a value of the wrong type gets an error that shows what to pass', () => {
    test('for a permission', async ({ guild, discord }) => {
        // justified: the test is about a name that the type rejects
        const typo = 'BanMember' as PermissionName;
        expect(() => guild.member('mod', { permissions: [typo] })).toThrow(setupError('BanMember'));
        expect(() => guild.bot.grant(typo)).toThrow(setupError('BanMember'));
        const alice = guild.member('alice');
        expect(() => alice.grant(typo)).toThrow(setupError('BanMember'));
        expect(alice.roles).toEqual([]);
        await expect(discord.join('New Server', { permissions: [typo] })).rejects.toThrow(setupError('BanMember'));

        // this throws if the call with the typo already added mod
        expect(guild.member('mod').inServer).toBe(true);
        await discord.join('New Server');
        await guild.bot.leave();
        await expect(discord.join(guild, { permissions: [typo] })).rejects.toThrow(setupError('BanMember'));
        expect(guild.bot.inServer).toBe(false);
    });

    test('for an option that takes a list', async ({ guild, discord }) => {
        // justified: the type rejects a single value here
        const one = 'BanMembers' as never;
        expect(() => guild.member('mod', { permissions: one })).toThrow(setupError('permissions'));
        expect(() => guild.role('staff', { permissions: one })).toThrow(setupError('permissions'));
        await expect(discord.join('Other', { permissions: one })).rejects.toThrow(setupError('permissions'));
        expect(() => guild.member('mod', { roles: guild.everyone as never })).toThrow(setupError('roles'));
        const forum = { type: ChannelType.GuildForum, tags: 'bug' as never } as const;
        expect(() => guild.channel('help', forum)).toThrow(setupError('tags'));
        // justified: the type takes each permission as its own argument
        expect(() => guild.bot.grant(['BanMembers'] as never)).toThrow(setupError("[ 'BanMembers' ]"));
        expect(() => guild.bot.grant([PermissionFlagsBits.BanMembers] as never)).toThrow(setupError('[ 4n ]'));
    });

    test('for a message', async ({ guild }) => {
        // justified: the test is about a value that the type rejects
        const channel = guild.general as unknown as TestReply;
        const alice = guild.member('alice');
        await expect(alice.click(channel, 'Confirm')).rejects.toThrow(
            setupError('The first argument has to be a reply')
        );
        await expect(alice.send('hi', { replyTo: channel })).rejects.toThrow(setupError('replyTo'));
        const none = undefined as never;
        await expect(alice.contextMenu('Report' as never, none)).rejects.toThrow(setupError('a member or a message'));
        await expect(alice.submit(channel)).rejects.toThrow(setupError('modal'));
        await expect(alice.send(channel as unknown as string)).rejects.toThrow(setupError('in(channel)'));
        await expect(alice.post(channel as unknown as string, 'hi')).rejects.toThrow(setupError('in(channel)'));
    });

    test('for a component', async ({ guild }) => {
        const alice = guild.member('alice');
        const hello = await alice.send('hello');
        // justified: the test is about calls that leave out the component
        await expect(alice.click(hello, undefined as never)).rejects.toThrow(setupError('second argument'));
        await expect(alice.select(hello, ['Red'] as never, [])).rejects.toThrow(setupError('second argument'));
    });

    test('for an emoji', async ({ guild }) => {
        const alice = guild.member('alice');
        const hello = await alice.send('hello');
        // justified: the test is about calls that leave out the emoji
        await expect(alice.react(hello, undefined as never)).rejects.toThrow(setupError('second argument'));
        await expect(alice.unreact(hello, undefined as never)).rejects.toThrow(setupError('second argument'));
    });

    test('for a role', async ({ guild }) => {
        const alice = guild.member('alice');
        // justified: the type only accepts a role from the server
        await expect(alice.addRole('Party' as never)).rejects.toThrow(setupError('A role has to be'));
        await expect(alice.removeRole('Party' as never)).rejects.toThrow(setupError('A role has to be'));
        const missing = guild.roles.find(({ name }) => name === 'Party') as never;
        expect(() => guild.member('bob', { roles: [missing] })).toThrow(setupError('passed undefined'));
        const [botRole = missing] = guild.bot.roles;
        await expect(guild.bot.removeRole(botRole)).rejects.toThrow(setupError('belongs to a bot'));
        expect(() => guild.member('bob', { roles: [botRole] })).toThrow(setupError('belongs to a bot'));
    });

    test('for an undefined channel or person', async ({ guild, discord }) => {
        const alice = guild.member('alice');
        // justified: a test often adds a ! to the result of find()
        const none = undefined as never;
        expect(() => alice.can('SendMessages', none)).toThrow(setupError('second argument'));
        expect(() => alice.in(none)).toThrow(setupError('a channel'));
        expect(() => alice.in(none)).toThrow(setupError('passed undefined'));
        await expect(alice.joinVoice(none)).rejects.toThrow(setupError('a channel'));
        expect(() => guild.general.allow(none, 'SendMessages')).toThrow(setupError('a role or a member'));
        expect(() => guild.general.message(none, 'hi')).toThrow(setupError('who sent the message'));
        expect(() => guild.member(none)).toThrow(setupError('a name'));
        expect(() => guild.member({ name: 'zed' } as never)).toThrow(setupError('a name'));
        expect(() => guild.member(guild.role('staff') as never)).toThrow(setupError('a name'));
        expect(() => discord.user(none)).toThrow(setupError('a name'));
        await expect(guild.join(none)).rejects.toThrow(setupError('a name'));
        await expect(discord.join(none)).rejects.toThrow(setupError('a name'));
        expect(() => guild.banReason(alice)).toThrow(setupError("alice isn't banned"));
    });

    test('for a route', ({ discord }) => {
        const answer = (): object => ({});
        // justified: the type rejects a method and a path in one string
        expect(() => {
            discord.route('GET /channels/:id' as never, answer as never, undefined as never);
        }).toThrow(setupError('second argument'));
    });

    test('for the option in autocomplete()', async ({ guild }) => {
        const alice = guild.member('alice');
        // justified: the type rejects an object here
        const typing = alice.autocomplete('remind' as never, { note: 'st' } as never, undefined as never);
        await expect(typing).rejects.toThrow(setupError('second argument'));
    });

    test('for an expected error', ({ discord }) => {
        // justified: an object with error codes returns undefined for a name with a typo
        expect(() => discord.expectError(undefined as never)).toThrow(setupError('first argument'));
        expect(() => discord.expectError('')).toThrow(setupError('passed an empty string'));
        const early = (): unknown => discord.expectError(RESTJSONErrorCodes.MissingPermissions);
        expect(early).toThrow('after the action');
    });

    test('for post() in a channel that only takes messages', async ({ guild }) => {
        await expect(guild.member('alice').post('Title', 'text')).rejects.toThrow(setupError('send()'));
    });

    test('for an event', async ({ discord }) => {
        // justified: the type rejects both of these on purpose
        const camelCase = 'guildMemberAdd' as 'GUILD_MEMBER_ADD';
        const screaming = 'ENTITLEMENT_CREATE' as 'entitlementCreate';
        await expect(discord.dispatch(camelCase, {} as never)).rejects.toThrow(setupError('guildMemberAdd'));
        await expect(discord.webhookEvent(screaming, {} as never)).rejects.toThrow(setupError('entitlementCreate'));
    });

    test('for the payload of an event', async ({ guild, discord }) => {
        // justified: the type rejects the test's own objects here
        const typing = { guild_id: guild.id, member: { user: guild.member('alice') } } as never;
        await expect(discord.dispatch('TYPING_START', typing)).rejects.toThrow(setupError('TestMember'));
        const added = { user: discord.user('carl'), guild, scopes: [] } as never;
        const sent = discord.webhookEvent(WebhookEvents.ApplicationAuthorized, added);
        await expect(sent).rejects.toThrow(setupError('TestUser'));
    });

    test('for an event from a server channel without guild_id', async ({ guild, core, discord }) => {
        const alice = guild.member('alice');
        const typing = { channel_id: guild.general.id, user_id: alice.id, timestamp: 0 };
        await expect(discord.dispatch('TYPING_START', typing)).rejects.toThrow(setupError('guild_id'));

        const typed: string[] = [];
        core.bot.client.once(Events.TypingStart, ({ user }) => void typed.push(user.id));
        await discord.dispatch('TYPING_START', { ...typing, guild_id: guild.id, member: alice.data });
        expect(typed).toEqual([alice.id]);
    });

    test('but not for a DM or an ephemeral message because Discord sends those without guild_id', async ({
        guild,
        core,
        discord
    }) => {
        const alice = guild.member('alice');
        const dm = await alice.in(alice.dm).send('Hi in a DM');
        const message = guild.general.message(guild.bot, 'Only you can see this');
        const flags = MessageFlags.Ephemeral;
        const seen: string[] = [];
        core.bot.client.on(Events.MessageCreate, ({ content }) => void seen.push(content));
        // discord.js ignores a message that it already has
        await discord.dispatch('MESSAGE_CREATE', { ...dm.data, id: `${BigInt(dm.id) + 1n}` });
        await discord.dispatch('MESSAGE_CREATE', { ...message.data, flags });
        expect(seen).toEqual(['Hi in a DM', 'Only you can see this']);
    });

    test('for an option of a command', async ({ guild }) => {
        const alice = guild.member('alice', { permissions: ['BanMembers'] });
        // justified: the test is about an option that the type rejects
        const typo = { traget: alice } as unknown as { target: typeof alice };
        await expect(alice.slash('ban', typo)).rejects.toThrow('traget');
    });

    test('for a menu command of another kind', async ({ guild, core }) => {
        const body = { type: ApplicationCommandType.Message, name: 'Report' };
        await core.rest.post(Routes.applicationCommands(guild.bot.id), { body });
        const alice = guild.member('alice');
        // justified: the bot deploys this one in the test, and codegen doesn't have it
        const run = alice.contextMenu('Report' as never, alice);
        await expect(run).rejects.toThrow(/Report \(user command\).*Report \(message command\)/s);
    });
});

test("vi.useFakeTimers() is an error because it replaces the kit's clock", async ({ guild, discord }) => {
    vi.useFakeTimers();
    await expect(discord.advance('1h')).rejects.toThrow(setupError('vi.useFakeTimers()'));
    await expect(guild.member('alice').send('hi')).rejects.toThrow(setupError('discord.advance()'));
});

test("discord.advance() can't move the clock after vi.useRealTimers()", async ({ discord }) => {
    vi.useRealTimers();
    await expect(discord.advance('1h')).rejects.toThrow(setupError('after vi.useRealTimers()'));
});

test('revoke() checks the other roles of a member who is in a timeout', async ({ guild }) => {
    const vip = guild.role('VIP', { permissions: ['BanMembers'] });
    const alice = guild.member('alice', { roles: [vip], permissions: ['BanMembers'] });
    const until = new Date(Date.now() + 60_000).toISOString();
    await guild.owner.rest.patch(Routes.guildMember(guild.id, alice.id), {
        body: { communication_disabled_until: until }
    });
    expect(() => alice.revoke('BanMembers')).toThrow(setupError('BanMembers'));
});

test('revoke() is an error when the member still has the permission from another role', ({ guild }) => {
    const alice = guild.member('alice', { permissions: ['BanMembers'] });
    alice.revoke('BanMembers');
    expect(alice.can('BanMembers')).toBe(false);
    alice.grant('KickMembers');
    expect(() => alice.revoke('KickMembers', 'SendMessages')).toThrow(setupError('SendMessages'));
    // discord.js has two names for this one
    guild.everyone.grant('ManageGuildExpressions');
    expect(() => alice.revoke('ManageGuildExpressions')).toThrow(setupError('also has ManageGuildExpressions from'));
    expect(alice.can('KickMembers')).toBe(true);

    const bob = guild.member('bob');
    expect(() => bob.revoke('SendMessages')).toThrow(setupError('SendMessages'));
    expect(bob.data.roles).toEqual([]);
});

test("a name that Discord doesn't accept is an error", ({ guild }) => {
    expect(() => guild.emoji('not a name')).toThrow(setupError('not a name'));
    expect(() => guild.member('alice', { nickname: 'a'.repeat(33) })).toThrow(setupError('32'));
});

test('a second #general or @everyone is an error that shows the first one', ({ guild }) => {
    expect(() => guild.channel('general')).toThrow(setupError('guild.general.'));
    expect(() => guild.role('@everyone')).toThrow(setupError('guild.everyone.'));
});

test('a second emoji with the same name needs an id', ({ guild }) => {
    guild.emoji('party');
    expect(() => guild.emoji('party')).toThrow(setupError('named party'));
    expect(guild.emoji('party', { id: '123456789012345678' }).name).toBe('party');
});

test('an empty id is an error that mentions .env.test', ({ guild }) => {
    expect(() => guild.channel('mod-log', { id: '' })).toThrow(setupError('.env.test'));
});

describe('a deleted channel', () => {
    test('is another channel than a new one with the same id', async ({ guild }) => {
        const first = guild.channel('one');
        await guild.owner.rest.delete(Routes.channel(first.id));
        const second = guild.channel('two', { id: first.id });
        expect(second.name).toBe('two');
        expect(guild.channels).toContain(second);
    });

    test("can't be joined, or get permissions or messages", async ({ guild }) => {
        const room = guild.channel('Duo', { type: ChannelType.GuildVoice });
        const alice = guild.member('alice');
        await guild.owner.rest.delete(Routes.channel(room.id));

        await expect(alice.joinVoice(room)).rejects.toThrow(setupError('deleted #Duo'));
        expect(() => room.allow(alice, 'Connect')).toThrow(setupError('deleted #Duo'));
        expect(() => room.message(alice, 'hi')).toThrow(setupError('deleted #Duo'));
    });

    test('throws when a test reads its messages or threads', async ({ guild }) => {
        const temp = guild.channel('temp');
        await guild.member('alice').in(temp).send('hi');
        await guild.owner.rest.delete(Routes.channel(temp.id));

        expect(() => temp.messages).toThrow(setupError('deleted #temp'));
        expect(() => temp.threads).toThrow(setupError('deleted #temp'));
    });

    test('makes message.channel throw for its old messages', async ({ guild }) => {
        const temp = guild.channel('temp');
        const message = await guild.member('alice').in(temp).send('hi');
        await guild.owner.rest.delete(Routes.channel(temp.id));

        expect(message.text).toBe('hi');
        expect(() => message.channel).toThrow(setupError('deleted the channel'));
    });
});

test("a command option only accepts what Discord's app would list", async ({ guild, discord, core }) => {
    await core.bot.client.application?.commands.create({
        name: 'pick',
        description: 'Pick something',
        options: [
            { type: ApplicationCommandOptionType.Role, name: 'role', description: 'A role' },
            { type: ApplicationCommandOptionType.Channel, name: 'channel', description: 'A channel' },
            {
                type: ApplicationCommandOptionType.Channel,
                name: 'room',
                description: 'A voice channel',
                channelTypes: [ChannelType.GuildVoice]
            }
        ]
    });
    const other = discord.guild('Other');
    const temp = guild.channel('temp');
    const vip = guild.role('vip');
    await guild.owner.rest.delete(Routes.channel(temp.id));
    await guild.owner.rest.delete(Routes.guildRole(guild.id, vip.id));

    const alice = guild.member('alice');
    // justified: codegen doesn't have a command that only this test adds
    const pick = (options: object, by = alice.in(guild.general)): Promise<unknown> =>
        by.slash('pick' as 'ban', options as never);
    await expect(pick({ role: other.role('admin') })).rejects.toThrow(setupError('admin'));
    await expect(pick({ role: vip })).rejects.toThrow(setupError('vip'));
    await expect(pick({ channel: other.general })).rejects.toThrow(setupError(`isn't in ${guild.name}`));
    await expect(pick({ channel: temp })).rejects.toThrow(setupError('deleted #temp'));
    await expect(pick({ room: guild.general })).rejects.toThrow('GuildVoice');

    const inDm = alice.in(alice.dm);
    await expect(pick({ role: guild.everyone }, inDm)).rejects.toThrow(setupError("a DM doesn't have roles"));
    await expect(pick({ channel: guild.general }, inDm)).rejects.toThrow(setupError("isn't in this DM"));
});

test('an age-restricted command only works in an age-restricted channel and its threads', async ({
    guild,
    core,
    discord
}) => {
    await core.bot.client.application?.commands.create({ name: 'adult', description: 'For adults', nsfw: true });
    const alice = guild.member('alice');
    // justified: codegen doesn't have a command that only this test adds
    const run = (channel = guild.general): Promise<unknown> => alice.in(channel).slash('adult' as 'ban', {} as never);
    await expect(run()).rejects.toThrow('age-restricted');

    const lounge = guild.channel('lounge', { data: { nsfw: true } });
    const body = { name: 'late', type: ChannelType.PublicThread };
    await alice.rest.post(Routes.threads(lounge.id), { body });
    for (const channel of [lounge, ...lounge.threads]) {
        await run(channel);
        discord.expectError(SeedcordErrorCode.TestingHandlerMissing);
    }
    expect(lounge.threads).toHaveLength(1);
});

test("the owner of a server can't leave it", async ({ guild }) => {
    await expect(guild.owner.leave()).rejects.toThrow(setupError('owner'));
    await expect(guild.owner.rest.delete(Routes.userGuild(guild.id))).rejects.toThrow('Invalid Guild');
    expect(guild.owner.inServer).toBe(true);
});

test("a bot can't use commands", async ({ guild }) => {
    guild.bot.grant('BanMembers');
    const banning = guild.bot.slash('ban', { target: guild.member('spammer') });
    await expect(banning).rejects.toThrow(setupError('is a bot'));
});

test("an event that crashes outside seedcord's error handling is an error", ({ core, discord }) => {
    const error = new Error('the dispatch broke');
    core.bus[PublishDefault]('unhandledEventError', { error, name: Events.GuildMemberAdd });
    expect(discord.expectError('the dispatch broke')).toBe(error);
});

test('a second server with the same name needs an id', ({ discord, guild }) => {
    expect(() => discord.guild(guild.name)).toThrow(setupError(guild.name));
});
