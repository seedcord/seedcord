import { ChannelType, MessageFlags, OverwriteType, RESTJSONErrorCodes } from 'discord-api-types/v10';
import { describe, expect, test } from 'vitest';

import { bitsOf } from '#src/discord/permissions';

import { FakeServer } from './fakeDiscord';

import type { PermissionName } from '#src/discord/permissions';

const { GuildCategory, GuildText } = ChannelType;
const refused = { code: RESTJSONErrorCodes.MissingPermissions };

describe('the order of roles', () => {
    test('counts up from 1 after the bot moves one', async () => {
        const server = new FakeServer();
        const { guild, world } = server;
        server.grant('ManageRoles');
        const botRole = world.role(guild, guild.personalRoles.get(world.bot.id) ?? '');
        botRole.position = 10;
        const [older, first, second] = ['older', 'a', 'b'].map((name) =>
            world.addRole(guild, { name, permissions: 0n })
        );
        const path = `/guilds/${guild.id}/roles`;

        // real Discord gave the same positions to two new roles above an older one
        await server.call('PATCH', path, [
            { id: first?.id, position: 2 },
            { id: second?.id, position: 1 }
        ]);
        expect([second, older, first, botRole].map((role) => role?.position)).toEqual([1, 2, 3, 4]);

        await server.call('PATCH', path, [{ id: first?.id, position: 1 }]);
        expect([second, first, older, botRole].map((role) => role?.position)).toEqual([1, 2, 3, 4]);
    });

    test('only changes below the highest role of the bot', async () => {
        const server = new FakeServer();
        const { guild, world } = server;
        server.grant('ManageRoles');
        world.role(guild, guild.personalRoles.get(world.bot.id) ?? '').position = 5;
        const admin = world.addRole(guild, { name: 'admin', permissions: 0n, position: 9 });
        const member = world.addRole(guild, { name: 'member', permissions: 0n });
        const move = (id: string, position: number): ReturnType<FakeServer['call']> =>
            server.call('PATCH', `/guilds/${guild.id}/roles`, [{ id, position }]);

        await expect(move(admin.id, 1)).resolves.toMatchObject(refused);
        await expect(move(member.id, 9)).resolves.toMatchObject(refused);
        await expect(move(member.id, 2)).resolves.toMatchObject({ status: 200 });
    });

    test('can change when the bot sends every role, like discord.js does', async () => {
        const server = new FakeServer();
        const { guild, world } = server;
        server.grant('ManageRoles');
        const botRole = world.role(guild, guild.personalRoles.get(world.bot.id) ?? '');
        botRole.position = 3;
        const [first, second] = ['a', 'b'].map((name, index) =>
            world.addRole(guild, { name, permissions: 0n, position: 2 - index })
        );
        const order = [guild.id, first?.id, second?.id, botRole.id];

        await expect(
            server.call(
                'PATCH',
                `/guilds/${guild.id}/roles`,
                order.map((id, position) => ({ id, position }))
            )
        ).resolves.toMatchObject({ status: 200 });
        expect([first, second, botRole].map((role) => role?.position)).toEqual([1, 2, 3]);
    });
});

test('a server holds 250 roles and 500 channels', async () => {
    const server = new FakeServer();
    const { guild, world } = server;
    server.grant('ManageRoles', 'ManageChannels');
    while (guild.roles.size < 250) world.addRole(guild, { name: 'a', permissions: 0n });
    while (world.channelsOf(guild).length < 500) world.addChannel(guild, 'a', ChannelType.GuildText);

    await expect(server.call('POST', `/guilds/${guild.id}/roles`, { name: 'b' })).resolves.toMatchObject({
        code: RESTJSONErrorCodes.MaximumNumberOfGuildRolesReached
    });
    await expect(server.call('POST', `/guilds/${guild.id}/channels`, { name: 'b' })).resolves.toMatchObject({
        code: RESTJSONErrorCodes.MaximumNumberOfGuildChannelsReached
    });
});

test('the bot can count the members of each role', async () => {
    const server = new FakeServer();
    const { guild, world } = server;
    const role = world.addRole(guild, { name: 'staff', permissions: 0n });
    world.addMember(guild, world.addUser('alice')).roles.push(role.id);
    await expect(server.read(`/guilds/${guild.id}/roles/member-counts`)).resolves.toEqual({
        [guild.personalRoles.get(world.bot.id) ?? '']: 1,
        [role.id]: 1
    });
});

test("a member's roles never include @everyone", async () => {
    const server = new FakeServer();
    const { guild, world } = server;
    server.grant('ManageRoles');
    const vip = world.addRole(guild, { name: 'vip', permissions: 0n });
    const alice = world.addMember(guild, world.addUser('alice'));

    // discord.js sends every role in its cache, @everyone included
    await server.call('PATCH', `/guilds/${guild.id}/members/${alice.user.id}`, { roles: [guild.id, vip.id] });
    expect(alice.roles).toEqual([vip.id]);
});

// Routes.user('@me') from discord-api-types encodes the @
test.for(['@me', '%40me'])("/users/%s checks a logged-in user's token", async (me) => {
    const { discord } = new FakeServer();
    const headers = { authorization: 'Bearer expired' };
    const response = await discord.fetch(`https://discord.com/api/v10/users/${me}`, { headers });
    expect(response.status).toBe(401);
});

test('the application shows how many servers the bot is in', async () => {
    const server = new FakeServer();
    server.world.addGuild('Other');
    await expect(server.read('/applications/@me')).resolves.toMatchObject({ approximate_guild_count: 2 });
});

test('a bot can change its own application', async () => {
    const server = new FakeServer();
    const change = (body: object): Promise<{ status: number }> => server.call('PATCH', '/applications/@me', body);
    const verifyUrl = 'https://bot.example/linked-roles/verify';

    await change({ description: 'Rolls dice', tags: ['dice'] });
    await change({ role_connections_verification_url: verifyUrl });
    await expect(change({ role_connections_verification_url: 'nope' })).resolves.toMatchObject({ status: 400 });
    await expect(change({ tags: ['x'.repeat(21)] })).resolves.toMatchObject({ status: 400 });

    await expect(server.read('/applications/@me')).resolves.toMatchObject({
        id: server.world.applicationId,
        description: 'Rolls dice',
        tags: ['dice'],
        role_connections_verification_url: verifyUrl
    });
    // Discord calls this url before it saves it
    await expect(change({ interactions_endpoint_url: 'https://bot.example' })).rejects.toThrow(
        'interactions_endpoint_url'
    );
});

test("a channel can move into a category and copy the category's permissions", async () => {
    const server = new FakeServer();
    const { guild, world } = server;
    server.grant('ManageChannels', 'ManageRoles');
    const category = world.addChannel(guild, 'staff', ChannelType.GuildCategory, {
        permission_overwrites: [{ id: guild.id, type: 0, allow: '0', deny: '2048' }]
    });

    await server.call('PATCH', `/guilds/${guild.id}/channels`, [
        { id: server.general, parent_id: category.id, lock_permissions: true },
        { id: server.general, position: 7 }
    ]);

    expect(world.channel(server.general)).toMatchObject({
        position: 7,
        parent_id: category.id,
        permission_overwrites: category.permission_overwrites
    });
});

describe('a request that moves channels', () => {
    const overwrite = (id: string, field: 'allow' | 'deny', permission: PermissionName): object => {
        const nothing = { id, type: OverwriteType.Role, allow: '0', deny: '0' };
        return { permission_overwrites: [{ ...nothing, [field]: String(bitsOf([permission])) }] };
    };
    const move = (server: FakeServer, ...moves: object[]): ReturnType<FakeServer['call']> =>
        server.call('PATCH', `/guilds/${server.guild.id}/channels`, moves);

    test('can reorder the channels of a category that the bot manages', async () => {
        const server = new FakeServer();
        const { guild, world } = server;
        const managed = overwrite(server.botRole.id, 'allow', 'ManageChannels');
        const category = world.addChannel(guild, 'tickets', GuildCategory, managed);
        const ticket = world.addChannel(guild, 'ticket', GuildText, { parent_id: category.id });

        await expect(move(server, { id: ticket.id, position: 9 })).resolves.toMatchObject({ status: 204 });
        const both = [ticket.id, server.general].map((id) => ({ id, position: 4 }));
        await expect(move(server, ...both)).resolves.toMatchObject(refused);
        expect(ticket.position).toBe(9);

        // the permission in the server is enough, even when the category denies it
        server.grant('ManageChannels');
        Object.assign(category, overwrite(server.botRole.id, 'deny', 'ManageChannels'));
        await expect(move(server, { id: ticket.id, position: 5 })).resolves.toMatchObject({ status: 204 });
    });

    test("can reorder a channel that the bot can't see, and can't move it to another category", async () => {
        const server = new FakeServer();
        const { guild, world } = server;
        server.grant('ManageChannels');
        const category = world.addChannel(guild, 'tickets', GuildCategory);
        const secret = world.addChannel(guild, 'secret', GuildText, overwrite(guild.id, 'deny', 'ViewChannel'));

        await expect(move(server, { id: secret.id, position: 9 })).resolves.toMatchObject({ status: 204 });
        await expect(move(server, { id: secret.id, parent_id: category.id })).resolves.toMatchObject({
            status: 403,
            code: RESTJSONErrorCodes.MissingAccess
        });
        expect(secret).toMatchObject({ position: 9, parent_id: null });
    });

    test("can use a category that the bot can't see, where it loses its permissions", async () => {
        const server = new FakeServer();
        const { guild, world } = server;
        server.grant('ManageChannels');
        const secret = world.addChannel(guild, 'secret', GuildCategory, overwrite(guild.id, 'deny', 'ViewChannel'));

        await expect(move(server, { id: server.general, parent_id: secret.id })).resolves.toMatchObject({
            status: 204
        });
        expect(world.permissionsIn(secret, world.bot.id)).toBe(0n);
    });

    test('needs ManageChannels in the server only when the category changes', async () => {
        const server = new FakeServer();
        const { guild, world } = server;
        const managed = overwrite(server.botRole.id, 'allow', 'ManageChannels');
        const ticket = world.addChannel(guild, 'ticket', GuildText, managed);

        const renamed = server.call('PATCH', `/channels/${ticket.id}`, { name: 'closed' });
        await expect(renamed).resolves.toMatchObject({ status: 200 });
        expect(ticket.name).toBe('closed');
    });

    test('needs ManageChannels in the channel and in its new category', async () => {
        const server = new FakeServer();
        const { guild, world } = server;
        const managed = overwrite(server.botRole.id, 'allow', 'ManageChannels');
        const mine = world.addChannel(guild, 'mine', GuildCategory, managed);
        const other = world.addChannel(guild, 'other', GuildCategory);
        const ticket = world.addChannel(guild, 'ticket', GuildText, { parent_id: mine.id });
        Object.assign(ticket, managed);

        for (const parent of [other.id, null]) {
            await expect(move(server, { id: ticket.id, parent_id: parent })).resolves.toMatchObject(refused);
        }
        await expect(move(server, { id: server.general, parent_id: mine.id })).resolves.toMatchObject(refused);
        Object.assign(mine, { permission_overwrites: [] });
        // discord.js sends parent_id each time a bot passes `parent` to edit(), even if it's the same category
        const renamed = server.call('PATCH', `/channels/${ticket.id}`, { name: 'closed', parent_id: mine.id });
        await expect(renamed).resolves.toMatchObject({ status: 200 });
        server.grant('ManageChannels');
        await expect(move(server, { id: ticket.id, parent_id: other.id })).resolves.toMatchObject({ status: 204 });
    });

    test('ignores a channel of another server', async () => {
        const server = new FakeServer();
        server.grant('ManageChannels');
        const elsewhere = server.world.addChannel(server.world.addGuild('Other'), 'far', GuildText, { position: 1 });

        await expect(move(server, { id: elsewhere.id, position: 9 })).resolves.toMatchObject({ status: 204 });
        expect(elsewhere.position).toBe(1);
    });

    test("doesn't move any channel when Discord refuses one of them", async () => {
        const server = new FakeServer();
        const { guild, world } = server;
        server.grant('ManageChannels');
        const staff = world.addChannel(guild, 'staff', GuildCategory, overwrite(guild.id, 'deny', 'SendMessages'));
        const other = world.addChannel(guild, 'other', GuildText, { position: 1 });

        const locked = { id: server.general, parent_id: staff.id, lock_permissions: true };
        await expect(move(server, { id: other.id, position: 7 }, locked)).resolves.toMatchObject(refused);
        const both = [other.id, server.general].map((id) => ({ id, parent_id: staff.id }));
        const code = RESTJSONErrorCodes.OnlyOneChannelCanHaveAParentIdModifiedAtATime;
        await expect(move(server, ...both)).resolves.toMatchObject({ status: 400, code });
        expect(other).toMatchObject({ position: 1, parent_id: null });
    });
});

test('the bot can list the webhooks and the active threads of a server', async () => {
    const server = new FakeServer();
    const { guild } = server;
    server.grant('ManageWebhooks', 'CreatePublicThreads', 'ManageThreads');
    const webhook = await server.call('POST', `/channels/${server.general}/webhooks`, { name: 'logs' });
    const threads = `/channels/${server.general}/threads`;
    const open = await server.call('POST', threads, { name: 'open', type: ChannelType.PublicThread });
    const old = await server.call('POST', threads, { name: 'old', type: ChannelType.PublicThread });
    await server.call('PATCH', `/channels/${old.id}`, { archived: true });

    await expect(server.read(`/guilds/${guild.id}/webhooks`)).resolves.toMatchObject([{ id: webhook.id }]);
    await expect(server.read(`/guilds/${guild.id}/threads/active`)).resolves.toMatchObject({
        threads: [{ id: open.id }],
        members: [{ id: open.id }]
    });
});

test("a webhook's avatar only changes with a new picture", async () => {
    const server = new FakeServer();
    server.grant('ManageWebhooks');
    const { id } = await server.call('POST', `/channels/${server.general}/webhooks`, { name: 'logs' });
    const avatars: unknown[] = [];
    const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    for (const extraByte of [1, 2, 1]) {
        const bytes = Buffer.concat([Buffer.from(png, 'base64'), Buffer.from([extraByte])]);
        const avatar = `data:image/png;base64,${bytes.toString('base64')}`;
        await server.call('PATCH', `/webhooks/${id}`, { avatar });
        avatars.push(server.world.webhooks.get(id)?.avatar);
    }
    const [first, second, third] = avatars;
    expect(first).toEqual(expect.any(String));
    expect(second).toEqual(expect.any(String));
    expect(second).not.toBe(first);
    expect(third).toBe(first);
});

test('the bot needs ManageWebhooks to read a webhook without its token', async () => {
    const server = new FakeServer();
    const owner = server.world.user(server.guild.ownerId);
    const path = `/channels/${server.general}/webhooks`;
    await server.discord.act(owner, { method: 'POST', path, body: { name: 'logs' } });
    const [{ id = '', token = '' } = {}] = server.world.webhooks.values();

    await expect(server.call('GET', `/webhooks/${id}/${token}`)).resolves.toMatchObject({ status: 200 });
    await expect(server.call('GET', `/webhooks/${id}`)).resolves.toMatchObject(refused);

    await server.call('PATCH', `/webhooks/${id}/${token}`, { name: 'audit' });
    const renamed = await server.read(`/webhooks/${id}/${token}`);
    expect(renamed).toMatchObject({ name: 'audit' });
    // Discord doesn't return the webhook's creator on a route with the token
    expect(renamed).not.toHaveProperty('user');
    await expect(server.call('DELETE', `/webhooks/${id}/${token}`)).resolves.toMatchObject({ status: 204 });
    expect(server.world.webhooks.size).toBe(0);
});

test('only the bot can read its own webhook without ManageWebhooks', async () => {
    const server = new FakeServer();
    server.grant('ManageWebhooks');
    const { id } = await server.call('POST', `/channels/${server.general}/webhooks`, { name: 'logs' });
    server.revoke('ManageWebhooks');

    await expect(server.call('GET', `/webhooks/${id}`)).resolves.toMatchObject({ status: 200 });
    const { user: alice } = server.world.addMember(server.guild, server.world.addUser('alice'));
    await expect(server.discord.act(alice, { method: 'GET', path: `/webhooks/${id}` })).rejects.toMatchObject(refused);
    await expect(server.call('PATCH', `/webhooks/${id}`, { name: 'audit' })).resolves.toMatchObject(refused);
    await expect(server.call('DELETE', `/webhooks/${id}`)).resolves.toMatchObject(refused);
});

test('a webhook cannot move to a channel of another server', async () => {
    const server = new FakeServer();
    server.grant('ManageWebhooks', 'ManageChannels');
    const { id } = await server.call('POST', `/channels/${server.general}/webhooks`, { name: 'logs' });
    const inOther = server.world.addChannel(server.world.addGuild('Other'), 'other', ChannelType.GuildText);
    await expect(server.call('PATCH', `/webhooks/${id}`, { channel_id: inOther.id })).resolves.toMatchObject({
        status: 404,
        code: RESTJSONErrorCodes.UnknownChannel
    });
});

test("nobody can give, take, or delete the bot's own role", async () => {
    const server = new FakeServer();
    const { guild, world } = server;
    const roleId = guild.personalRoles.get(world.bot.id) ?? '';
    const owner = world.user(guild.ownerId);
    const role = `/roles/${roleId}`;
    for (const [method, path] of [
        ['PUT', `/members/${owner.id}${role}`],
        ['DELETE', `/members/${world.bot.id}${role}`],
        ['DELETE', role]
    ] as const) {
        const acting = server.discord.act(owner, { method, path: `/guilds/${guild.id}${path}` });
        await expect(acting).rejects.toMatchObject(refused);
    }
});

test('the bot can only move someone to a voice channel of the same server', async () => {
    const server = new FakeServer();
    const { guild, world } = server;
    server.grant('MoveMembers');
    const [lounge, stage] = [ChannelType.GuildVoice, ChannelType.GuildStageVoice].map((type) =>
        world.addChannel(guild, 'voice', type)
    );
    const elsewhere = world.addChannel(world.addGuild('Other'), 'voice', ChannelType.GuildVoice);
    const alice = world.addMember(guild, world.addUser('alice'));
    world.moveVoice(guild, alice, lounge?.id ?? null);
    const move = (channel: string): Promise<unknown> =>
        server.call('PATCH', `/guilds/${guild.id}/members/${alice.user.id}`, { channel_id: channel });

    await expect(move(server.general)).resolves.toMatchObject({ status: 400 });
    await expect(move(elsewhere.id)).resolves.toMatchObject({ status: 404 });
    expect(guild.voice.get(alice.user.id)).toBe(lounge?.id);
    await expect(move(stage?.id ?? '')).resolves.toMatchObject({ status: 200 });
});

test.for(['Clyde', 'my discord', 'everyone'])('a webhook message cannot come from "%s"', async (username) => {
    const server = new FakeServer();
    server.grant('ManageWebhooks');
    const { id } = await server.call('POST', `/channels/${server.general}/webhooks`, { name: 'logs' });
    const { token = '' } = server.world.webhooks.get(id) ?? {};
    const execute = `/webhooks/${id}/${token}?wait=true`;

    await expect(server.call('POST', execute, { content: 'a', username })).resolves.toMatchObject({
        code: RESTJSONErrorCodes.InvalidFormBodyOrContentType
    });
    await expect(server.call('POST', execute, { content: 'a', username: 'logs' })).resolves.toMatchObject({
        status: 200
    });
});

describe('a webhook that the bot made', () => {
    async function serverWithWebhook(): Promise<{ server: FakeServer; execute: string }> {
        const server = new FakeServer();
        server.grant('ManageWebhooks');
        const { id } = await server.call('POST', `/channels/${server.general}/webhooks`, { name: 'logs' });
        const { token = '' } = server.world.webhooks.get(id) ?? {};
        return { server, execute: `/webhooks/${id}/${token}?wait=true` };
    }

    test('only pings everyone if the bot can', async () => {
        const { server, execute } = await serverWithWebhook();
        const pinged = async (): Promise<unknown> => {
            const { id } = await server.call('POST', execute, { content: '@everyone' });
            return server.world.messages.get(id)?.data.mention_everyone;
        };
        await expect(pinged()).resolves.toBe(false);
        server.grant('MentionEveryone');
        await expect(pinged()).resolves.toBe(true);
    });

    test('only posts in the threads of its own channel', async () => {
        const { server, execute } = await serverWithWebhook();
        const other = server.world.addChannel(server.guild, 'other', ChannelType.GuildText);
        const post = async (channel: string): Promise<unknown> => {
            const body = { name: 'a', type: ChannelType.PublicThread };
            const { id } = await server.call('POST', `/channels/${channel}/threads`, body);
            return server.call('POST', `${execute}&thread_id=${id}`, { content: 'a' });
        };
        await expect(post(server.general)).resolves.toMatchObject({ status: 200 });
        await expect(post(other.id)).resolves.toMatchObject({ status: 400, code: RESTJSONErrorCodes.UnknownChannel });
    });

    test("only finds its message in a thread with the thread's id", async () => {
        const { server, execute } = await serverWithWebhook();
        const { id: thread } = await server.call('POST', `/channels/${server.general}/threads`, {
            name: 'a',
            type: ChannelType.PublicThread
        });
        const { id } = await server.call('POST', `${execute}&thread_id=${thread}`, { content: 'a' });
        const message = `${execute.replace('?wait=true', '')}/messages/${id}`;

        await expect(server.call('PATCH', message, { content: 'b' })).resolves.toMatchObject({
            status: 404,
            code: RESTJSONErrorCodes.UnknownMessage
        });
        await expect(server.call('PATCH', `${message}?thread_id=${thread}`, { content: 'b' })).resolves.toMatchObject({
            status: 200
        });
    });
});

test('the bot can publish an announcement once', async () => {
    const server = new FakeServer();
    const news = server.world.addChannel(server.guild, 'news', ChannelType.GuildAnnouncement);
    const { id } = await server.call('POST', `/channels/${news.id}/messages`, { content: 'v2 is out' });
    const path = `/channels/${news.id}/messages/${id}`;

    await expect(server.call('POST', `${path}/crosspost`)).resolves.toMatchObject({ status: 200 });
    await expect(server.read(path)).resolves.toMatchObject({ flags: MessageFlags.Crossposted });
    await expect(server.call('POST', `${path}/crosspost`)).resolves.toMatchObject({
        code: RESTJSONErrorCodes.ThisMessageWasAlreadyCrossposted
    });
});

test('the bot cannot do anything in a server that it left', async () => {
    const server = new FakeServer();
    await expect(server.call('DELETE', `/users/@me/guilds/${server.guild.id}`)).resolves.toMatchObject({ status: 204 });
    await expect(
        server.call('POST', `/channels/${server.general}/messages`, { content: 'still here?' })
    ).resolves.toMatchObject({ code: RESTJSONErrorCodes.MissingAccess });
});

describe('the bans of a server', () => {
    test('come in pages of users', async () => {
        const server = new FakeServer();
        const { guild, world } = server;
        server.grant('BanMembers');
        const ids = ['a', 'b', 'c'].map((name) => world.addUser(name).id);
        for (const id of ids) await server.call('PUT', `/guilds/${guild.id}/bans/${id}`);
        const [first = '', , last = ''] = ids;

        const idsOf = async (query: string): Promise<string[]> => {
            // justified: the route returns ban objects
            const bans = (await server.read(`/guilds/${guild.id}/bans?${query}`)) as { user: { id: string } }[];
            return bans.map(({ user }) => user.id);
        };
        await expect(idsOf('')).resolves.toEqual(ids);
        await expect(idsOf('limit=2')).resolves.toEqual(ids.slice(0, 2));
        await expect(idsOf(`limit=2&after=${first}`)).resolves.toEqual(ids.slice(1));
        await expect(idsOf(`before=${last}&after=${first}`)).resolves.toEqual(ids.slice(0, 2));
        await expect(idsOf(`limit=1&before=${last}`)).resolves.toEqual(ids.slice(1, 2));
    });

    test('are readable with either permission', async () => {
        const server = new FakeServer();
        const path = `/guilds/${server.guild.id}/bans`;
        await expect(server.call('GET', path)).resolves.toMatchObject(refused);
        server.grant('ViewAuditLog');
        await expect(server.call('GET', path)).resolves.toMatchObject({ status: 200 });
    });
});

describe('the invites of a server', () => {
    test('are readable with either permission, and only ManageGuild shows how often people used them', async () => {
        const server = new FakeServer();
        server.grant('CreateInstantInvite');
        await server.call('POST', `/channels/${server.general}/invites`);
        const path = `/guilds/${server.guild.id}/invites`;
        await expect(server.call('GET', path)).resolves.toMatchObject(refused);

        server.grant('ViewAuditLog');
        await expect(server.read(path)).resolves.toMatchObject([{ guild_id: server.guild.id }]);
        await expect(server.read(path)).resolves.not.toHaveProperty('0.uses');

        server.grant('ManageGuild');
        await expect(server.read(path)).resolves.toMatchObject([{ uses: 0 }]);
    });

    test.for(['ManageChannels', 'ManageGuild'] as const)('can be deleted with %s', async (permission) => {
        const server = new FakeServer();
        server.grant('CreateInstantInvite');
        await server.call('POST', `/channels/${server.general}/invites`);
        const [code = ''] = server.world.invites.keys();
        await expect(server.call('DELETE', `/invites/${code}`)).resolves.toMatchObject(refused);

        server.grant(permission);
        await expect(server.call('DELETE', `/invites/${code}`)).resolves.toMatchObject({ status: 200 });
        expect(server.world.invites.size).toBe(0);
    });
});

test('the members of a server come in pages, in the order of their ids', async () => {
    const server = new FakeServer();
    const { guild, world } = server;
    const [older, newer] = ['1100000000000000100', '1100000000000000200'];
    for (const id of [newer, older]) world.addMember(guild, world.addUser(`user-${id}`, { id }));
    const page = (query: string): Promise<unknown> => server.read(`/guilds/${guild.id}/members${query}`);

    await expect(page('?limit=1')).resolves.toMatchObject([{ user: { id: older } }]);
    await expect(page(`?limit=1&after=${older}`)).resolves.toMatchObject([{ user: { id: newer } }]);
    await expect(page('/search?query=USER-&limit=1')).resolves.toMatchObject([{ user: { id: older } }]);
    await expect(page('?limit=ten')).resolves.toMatchObject({ code: RESTJSONErrorCodes.InvalidFormBodyOrContentType });
});

test("the bot's servers come in pages", async () => {
    const server = new FakeServer();
    const ids = [server.guild.id, ...['b', 'c'].map((name) => server.world.addGuild(name).id)];
    const idsOf = (query: string): Promise<string[]> => server.idsAt(`/users/@me/guilds?${query}`);

    await expect(idsOf('limit=2')).resolves.toEqual(ids.slice(0, 2));
    await expect(idsOf(`after=${ids[0] ?? ''}`)).resolves.toEqual(ids.slice(1));
    await expect(idsOf(`before=${ids[2] ?? ''}`)).resolves.toEqual(ids.slice(0, 2));
});

test('a query parameter that the fake ignores is an error', async () => {
    const server = new FakeServer();
    await expect(server.read(`/guilds/${server.guild.id}/roles?sort=name`)).rejects.toThrow('sort');
});

test.for(['owner_id', 'naem'])('%s in a change to a server is an error', async (field) => {
    const server = new FakeServer();
    server.grant('ManageGuild');
    const { guild, world } = server;
    const change = server.call('PATCH', `/guilds/${guild.id}`, { [field]: world.bot.id });
    await expect(change).rejects.toThrow(field);
});

test('a server and its invites have the member count when the bot asks for it', async () => {
    const server = new FakeServer();
    server.grant('CreateInstantInvite');
    await server.call('POST', `/channels/${server.general}/invites`);
    const [code = ''] = server.world.invites.keys();
    for (const path of [`/guilds/${server.guild.id}`, `/invites/${code}`]) {
        await expect(server.read(path)).resolves.not.toHaveProperty('approximate_member_count');
        // 2 because a new server already has its owner and the bot in it
        await expect(server.read(`${path}?with_counts=true`)).resolves.toMatchObject({ approximate_member_count: 2 });
    }
});
