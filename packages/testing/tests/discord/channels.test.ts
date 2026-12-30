import { ChannelType, GatewayDispatchEvents, OverwriteType, RESTJSONErrorCodes } from 'discord-api-types/v10';
import { describe, expect, test } from 'vitest';

import { bitsOf } from '#src/discord/permissions';

import { FakeServer } from './fakeDiscord';

import type { PermissionName } from '#src/discord/permissions';

const refused = { code: RESTJSONErrorCodes.MissingPermissions };

function serverWhereBotHas(...permissions: PermissionName[]): FakeServer {
    const server = new FakeServer();
    server.grant(...permissions);
    return server;
}

const denyEveryone = ({ guild }: FakeServer, ...permissions: PermissionName[]): object => ({
    id: guild.id,
    type: OverwriteType.Role,
    deny: String(bitsOf(permissions))
});

describe('permission overwrites', () => {
    test('of a new channel can only change permissions that the bot has', async () => {
        const server = serverWhereBotHas('ManageChannels');
        const create = (...denied: PermissionName[]): ReturnType<FakeServer['call']> =>
            server.call('POST', `/guilds/${server.guild.id}/channels`, {
                name: 'ticket',
                permission_overwrites: [denyEveryone(server, ...denied)]
            });
        await expect(create('ViewChannel')).resolves.toMatchObject({ status: 201 });
        await expect(create('ViewChannel', 'ManageMessages')).resolves.toMatchObject(refused);
    });

    test('of a new channel need an admin to change ManageRoles', async () => {
        const server = serverWhereBotHas('ManageChannels', 'ManageRoles');
        const body = { name: 'ticket', permission_overwrites: [denyEveryone(server, 'ManageRoles')] };
        await expect(server.call('POST', `/guilds/${server.guild.id}/channels`, body)).resolves.toMatchObject(refused);

        server.grant('Administrator');
        await expect(server.call('POST', `/guilds/${server.guild.id}/channels`, body)).resolves.toMatchObject({
            status: 201
        });
    });

    test('of an existing channel need ManageRoles', async () => {
        const server = serverWhereBotHas('ManageChannels');
        const path = `/channels/${server.general}`;
        const body = { permission_overwrites: [denyEveryone(server, 'SendMessages')] };
        await expect(server.call('PATCH', path, body)).resolves.toMatchObject(refused);
        await expect(server.call('PATCH', path, { topic: 'a' })).resolves.toMatchObject({ status: 200 });

        server.grant('ManageRoles');
        await expect(server.call('PATCH', path, body)).resolves.toMatchObject({ status: 200 });
    });

    test("can only change permissions that the bot has when they're set one at a time", async () => {
        const server = serverWhereBotHas('ManageRoles');
        const path = `/channels/${server.general}/permissions/${server.guild.id}`;
        await expect(server.call('PUT', path, denyEveryone(server, 'SendMessages'))).resolves.toMatchObject({
            status: 204
        });
        await expect(server.call('PUT', path, denyEveryone(server, 'ManageMessages'))).resolves.toMatchObject(refused);
    });
});

test('one overwrite of a category also updates its synced channels', async () => {
    const server = serverWhereBotHas('ManageRoles');
    const { guild, world } = server;
    const category = world.addChannel(guild, 'Tickets', ChannelType.GuildCategory);
    const ticket = world.addChannel(guild, 'ticket', ChannelType.GuildText, { parent_id: category.id });
    const updated: string[] = [];
    world.onEvent((_event, data) => updated.push((data as { id: string }).id));

    await server.call('PUT', `/channels/${category.id}/permissions/${guild.id}`, denyEveryone(server, 'SendMessages'));
    expect(updated).toEqual([category.id, ticket.id]);
});

test('deleting a category first updates each channel in it', async () => {
    const server = serverWhereBotHas('ManageChannels');
    const { guild, world } = server;
    const category = world.addChannel(guild, 'Tickets', ChannelType.GuildCategory);
    const ticket = world.addChannel(guild, 'ticket', ChannelType.GuildText, { parent_id: category.id });
    const events: object[] = [];
    world.onEvent((event, data) => events.push({ event, ...data }));

    await server.call('DELETE', `/channels/${category.id}`);
    expect(events).toMatchObject([
        { event: GatewayDispatchEvents.ChannelUpdate, id: ticket.id, parent_id: null },
        { event: GatewayDispatchEvents.ChannelDelete, id: category.id }
    ]);
});

test('the invites and webhooks of a channel are deleted with it', async () => {
    const server = serverWhereBotHas('ManageChannels', 'ManageGuild', 'ManageWebhooks', 'CreateInstantInvite');
    const channel = `/channels/${server.general}`;
    await server.call('POST', `${channel}/invites`, {});
    await server.call('POST', `${channel}/webhooks`, { name: 'logs' });

    await server.call('DELETE', channel);
    await expect(server.read(`/guilds/${server.guild.id}/invites`)).resolves.toEqual([]);
    await expect(server.read(`/guilds/${server.guild.id}/webhooks`)).resolves.toEqual([]);
});

test('a voice channel that the bot cannot connect to cannot be deleted', async () => {
    const server = serverWhereBotHas('ManageChannels');
    const voice = server.world.addChannel(server.guild, 'Voice', ChannelType.GuildVoice);
    voice.permission_overwrites = [
        { id: server.guild.id, type: OverwriteType.Role, allow: '0', deny: String(bitsOf(['Connect'])) }
    ];
    await expect(server.call('DELETE', `/channels/${voice.id}`)).resolves.toMatchObject(refused);
});

test('a forum keeps its defaults, and a new post starts with its slowmode', async () => {
    const server = serverWhereBotHas('ManageChannels');
    const defaults = {
        default_reaction_emoji: { emoji_id: null, emoji_name: '👍' },
        default_thread_rate_limit_per_user: 10,
        default_sort_order: 1
    };
    const { id } = await server.call('POST', `/guilds/${server.guild.id}/channels`, {
        name: 'help',
        type: ChannelType.GuildForum,
        ...defaults
    });
    await expect(server.read(`/channels/${id}`)).resolves.toMatchObject(defaults);

    await server.call('PATCH', `/channels/${id}`, { default_forum_layout: 2 });
    await expect(server.read(`/channels/${id}`)).resolves.toMatchObject({ ...defaults, default_forum_layout: 2 });

    const post = await server.call('POST', `/channels/${id}/threads`, { name: 'a', message: { content: 'b' } });
    await expect(server.read(`/channels/${post.id}`)).resolves.toMatchObject({ rate_limit_per_user: 10 });
});

test('a category holds 50 channels', async () => {
    const server = serverWhereBotHas('ManageChannels');
    const category = server.world.addChannel(server.guild, 'Tickets', ChannelType.GuildCategory);
    for (let index = 0; index < 50; index += 1) {
        server.world.addChannel(server.guild, `ticket-${String(index)}`, ChannelType.GuildText, {
            parent_id: category.id
        });
    }
    await expect(
        server.call('POST', `/guilds/${server.guild.id}/channels`, { name: 'ticket', parent_id: category.id })
    ).resolves.toMatchObject({ code: RESTJSONErrorCodes.InvalidFormBodyOrContentType });
    await expect(
        server.call('PATCH', `/channels/${server.general}`, { parent_id: category.id })
    ).resolves.toMatchObject({ code: RESTJSONErrorCodes.InvalidFormBodyOrContentType });
});
