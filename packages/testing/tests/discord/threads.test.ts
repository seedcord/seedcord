import {
    ChannelType,
    GatewayDispatchEvents,
    MessageFlags,
    MessageType,
    OverwriteType,
    RESTJSONErrorCodes
} from 'discord-api-types/v10';
import { describe, expect, test } from 'vitest';

import { guildCreatePayload } from '#src/discord/payloads';
import { bitsOf } from '#src/discord/permissions';

import { FakeServer } from './fakeDiscord';

import type { PermissionName } from '#src/discord/permissions';
import type { ChannelState } from '#src/discord/state';

const { MissingAccess, MissingPermissions, ThreadLocked } = RESTJSONErrorCodes;

async function serverWithThread(
    type = ChannelType.PublicThread
): Promise<{ server: FakeServer; thread: ChannelState }> {
    const server = new FakeServer();
    const { id } = await server.call('POST', `/channels/${server.general}/threads`, { name: 'help', type });
    return { server, thread: server.world.channel(id) };
}

const { MessageCreate, MessageUpdate, ThreadCreate, ThreadMemberUpdate, ThreadUpdate } = GatewayDispatchEvents;

test('a thread that starts from a message also changes that message', async () => {
    const server = new FakeServer();
    const messages = `/channels/${server.general}/messages`;
    const { id } = await server.call('POST', messages, { content: 'a' });
    const events: object[] = [];
    server.world.onEvent((event, data) => events.push({ event, ...data }));

    await server.call('POST', `${messages}/${id}/threads`, { name: 'help' });
    expect(events.slice(0, 2)).toMatchObject([
        { event: MessageUpdate, id, flags: MessageFlags.HasThread },
        { event: ThreadCreate, id }
    ]);
});

test('a message in an archived thread makes the thread active before it arrives', async () => {
    const { server, thread } = await serverWithThread();
    await server.call('PATCH', `/channels/${thread.id}`, { archived: true });
    const events: object[] = [];
    server.world.onEvent((event, data) => events.push({ event, ...data }));

    await server.call('POST', `/channels/${thread.id}/messages`, { content: 'a' });
    expect(events).toMatchObject([
        { event: ThreadUpdate, thread_metadata: { archived: false } },
        { event: ThreadMemberUpdate, id: thread.id, user_id: server.world.bot.id },
        { event: MessageCreate, content: 'a' }
    ]);
});

test('typing in a thread takes SendMessagesInThreads', async () => {
    const { server, thread } = await serverWithThread();
    const deny = (permission: PermissionName): void => {
        const overwrite = {
            id: server.guild.id,
            type: OverwriteType.Role,
            allow: '0',
            deny: String(bitsOf([permission]))
        };
        server.world.channel(server.general).permission_overwrites = [overwrite];
    };
    const type = (): Promise<unknown> => server.call('POST', `/channels/${thread.id}/typing`);

    deny('SendMessages');
    await expect(type()).resolves.toMatchObject({ status: 204 });
    deny('SendMessagesInThreads');
    await expect(type()).resolves.toMatchObject({ code: MissingPermissions });
});

test('the bot gets its membership again when someone opens an archived thread', async () => {
    const { server, thread } = await serverWithThread();
    const events: string[] = [];
    server.world.onEvent((event) => events.push(event));

    await server.call('PATCH', `/channels/${thread.id}`, { archived: true });
    await server.call('PATCH', `/channels/${thread.id}`, { archived: false });
    expect(events).toEqual([ThreadUpdate, ThreadUpdate, ThreadMemberUpdate]);
});

test('a bot that starts gets the active threads that it can see', async () => {
    const { server, thread: open } = await serverWithThread();
    server.grant('CreatePrivateThreads');
    const threads = `/channels/${server.general}/threads`;
    const archived = await server.call('POST', threads, { name: 'old', type: ChannelType.PublicThread });
    await server.call('PATCH', `/channels/${archived.id}`, { archived: true });
    const hidden = await server.call('POST', threads, { name: 'private', type: ChannelType.PrivateThread });
    await server.call('DELETE', `/channels/${hidden.id}/thread-members/@me`);

    expect(guildCreatePayload(server.world, server.guild)).toMatchObject({ threads: [{ id: open.id }] });
});

describe('a thread that the bot started', () => {
    test('can be renamed and archived without ManageThreads', async () => {
        const { server, thread } = await serverWithThread();
        await expect(server.call('PATCH', `/channels/${thread.id}`, { name: 'solved' })).resolves.toMatchObject({
            status: 200
        });
        await expect(server.call('PATCH', `/channels/${thread.id}`, { archived: true })).resolves.toMatchObject({
            status: 200
        });
    });

    test('needs ManageThreads to lock or delete', async () => {
        const { server, thread } = await serverWithThread();
        await expect(server.call('PATCH', `/channels/${thread.id}`, { locked: true })).resolves.toMatchObject({
            code: MissingPermissions
        });
        await expect(server.call('DELETE', `/channels/${thread.id}`)).resolves.toMatchObject({
            code: MissingPermissions
        });
    });

    test('refuses messages while it is locked', async () => {
        const { server, thread } = await serverWithThread();
        const messages = `/channels/${thread.id}/messages`;
        const { id } = await server.call('POST', messages, { content: 'a' });
        Object.assign(thread.thread?.metadata ?? {}, { locked: true });

        await expect(server.call('POST', messages, { content: 'b' })).resolves.toMatchObject({ code: ThreadLocked });
        await expect(server.call('PATCH', `${messages}/${id}`, { content: 'b' })).resolves.toMatchObject({
            code: ThreadLocked
        });

        server.grant('ManageThreads');
        await expect(server.call('POST', messages, { content: 'b' })).resolves.toMatchObject({ status: 200 });
    });
});

describe('the members of a private thread', () => {
    test('are the only ones who can see it', async () => {
        const { server, thread } = await serverWithThread(ChannelType.PrivateThread);
        const { world, guild } = server;
        const bob = world.addMember(guild, world.addUser('bob')).user;
        const mention = { content: `hi <@${bob.id}>` };
        expect(world.canSee(thread, bob.id)).toBe(false);

        await server.call('POST', `/channels/${thread.id}/messages`, mention);
        expect(world.canSee(thread, bob.id)).toBe(true);

        await server.call('DELETE', `/channels/${thread.id}/thread-members/${bob.id}`);
        expect(world.canSee(thread, bob.id)).toBe(false);

        await server.call('POST', `/channels/${thread.id}/messages`, mention);
        server.grant('KickMembers');
        await server.call('DELETE', `/guilds/${guild.id}/members/${bob.id}`);
        world.addMember(guild, bob);
        expect(world.canSee(thread, bob.id)).toBe(false);
    });

    test('are listed in the notices about who joined and who was removed', async () => {
        const { server, thread } = await serverWithThread(ChannelType.PrivateThread);
        const bob = server.world.addMember(server.guild, server.world.addUser('bob')).user;
        server.grant('ManageThreads');
        await server.call('PUT', `/channels/${thread.id}/thread-members/${bob.id}`);
        await server.call('DELETE', `/channels/${thread.id}/thread-members/${bob.id}`);

        const notices = server.world.messagesIn(thread).map(({ data }) => [data.type, data.mentions[0]?.id]);
        expect(notices).toEqual([
            [MessageType.RecipientAdd, bob.id],
            [MessageType.RecipientRemove, bob.id]
        ]);
    });

    test('are split into pages when the bot asks for their server profiles', async () => {
        const { server, thread } = await serverWithThread(ChannelType.PrivateThread);
        const { world, guild } = server;
        const bob = world.addMember(guild, world.addUser('bob')).user;
        await server.call('PUT', `/channels/${thread.id}/thread-members/${bob.id}`);
        const path = `/channels/${thread.id}/thread-members`;

        await expect(server.read(path)).resolves.toHaveLength(2);
        await expect(server.read(path)).resolves.not.toHaveProperty('0.member');
        await expect(server.read(`${path}?with_member=true&after=${world.bot.id}`)).resolves.toMatchObject([
            { user_id: bob.id, member: { user: { username: 'bob' } } }
        ]);
        await expect(server.read(`${path}?with_member=true&limit=1`)).resolves.toHaveLength(1);
    });

    test('include everyone with a role only after a message pings that role', async () => {
        const { server, thread } = await serverWithThread(ChannelType.PrivateThread);
        const { world, guild } = server;
        server.grant('ManageRoles');
        const staff = await server.call('POST', `/guilds/${guild.id}/roles`, { name: 'staff', mentionable: true });
        const bob = world.addMember(guild, world.addUser('bob'));
        const carl = world.addMember(guild, world.addUser('carl'));
        bob.roles.push(staff.id);
        const messages = `/channels/${thread.id}/messages`;

        const content = `<@&${staff.id}> <@${bob.user.id}>`;
        await server.call('POST', messages, { content, allowed_mentions: { parse: [] } });
        expect(world.canSee(thread, bob.user.id)).toBe(false);

        await server.call('POST', messages, { content: `<@&${staff.id}>` });
        expect(world.canSee(thread, bob.user.id)).toBe(true);
        expect(world.canSee(thread, carl.user.id)).toBe(false);
    });

    test("can't include someone who can't see the parent channel", async () => {
        const { server, thread } = await serverWithThread(ChannelType.PrivateThread);
        const stranger = server.world.addUser('stranger');
        await expect(server.call('PUT', `/channels/${thread.id}/thread-members/${stranger.id}`)).resolves.toMatchObject(
            { code: MissingAccess }
        );
    });

    test('include the bot only until it leaves', async () => {
        const { server, thread } = await serverWithThread(ChannelType.PrivateThread);
        await server.call('DELETE', `/channels/${thread.id}/thread-members/@me`);
        await expect(server.call('GET', `/channels/${thread.id}`)).resolves.toMatchObject({ code: MissingAccess });
    });
});
