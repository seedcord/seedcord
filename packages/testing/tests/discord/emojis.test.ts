import { RESTJSONErrorCodes } from 'discord-api-types/v10';
import { expect, test } from 'vitest';

import { guildPayload } from '#src/discord/payloads';

import { FakeServer } from './fakeDiscord';

const refused = { code: RESTJSONErrorCodes.MissingPermissions };
const image =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

test('the bot can change and delete an emoji that it made, with either permission', async () => {
    const server = new FakeServer();
    const emojis = `/guilds/${server.guild.id}/emojis`;
    server.grant('ManageGuildExpressions');
    await expect(server.call('POST', emojis, { name: 'party', image })).resolves.toMatchObject(refused);

    server.revoke('ManageGuildExpressions');
    for (const permission of ['CreateGuildExpressions', 'ManageGuildExpressions'] as const) {
        server.grant('CreateGuildExpressions');
        const { id, status } = await server.call('POST', emojis, { name: 'party', image });
        expect(status).toBe(201);
        server.revoke('CreateGuildExpressions');
        await expect(server.call('DELETE', `${emojis}/${id}`)).resolves.toMatchObject(refused);

        server.grant(permission);
        await expect(server.call('PATCH', `${emojis}/${id}`, { name: 'cake' })).resolves.toMatchObject({ id });
        await expect(server.call('DELETE', `${emojis}/${id}`)).resolves.toMatchObject({ status: 204 });
    }
});

test("the bot needs ManageGuildExpressions to change someone else's emoji", async () => {
    const server = new FakeServer();
    const { guild, world } = server;
    server.grant('CreateGuildExpressions');
    const emojis = `/guilds/${guild.id}/emojis`;
    const body = { name: 'party', image };
    await server.discord.act(world.user(guild.ownerId), { method: 'POST', path: emojis, body });
    const path = `${emojis}/${world.emojis.of(guild.id)[0]?.id ?? ''}`;
    await expect(server.call('PATCH', path, { name: 'cake' })).resolves.toMatchObject(refused);
    await expect(server.call('DELETE', path)).resolves.toMatchObject(refused);

    server.grant('ManageGuildExpressions');
    await expect(server.call('PATCH', path, { name: 'cake' })).resolves.toMatchObject({ status: 200 });
    await expect(server.call('DELETE', path)).resolves.toMatchObject({ status: 204 });
});

test('the bot only gets the creator of an emoji that it can change', async () => {
    const server = new FakeServer();
    const { guild, world } = server;
    const emojis = `/guilds/${guild.id}/emojis`;
    const { id } = world.addEmoji(guild.id, { name: 'party' });
    await expect(server.read(emojis)).resolves.not.toHaveProperty('0.user');

    server.grant('CreateGuildExpressions');
    await expect(server.read(emojis)).resolves.toMatchObject([{ user: { id: guild.ownerId } }]);
    await expect(server.read(`${emojis}/${id}`)).resolves.not.toHaveProperty('user');
    const own = await server.call('POST', emojis, { name: 'cake', image });
    await expect(server.read(`${emojis}/${own.id}`)).resolves.toMatchObject({ user: { id: world.bot.id } });

    server.grant('ManageGuildExpressions');
    server.revoke('CreateGuildExpressions');
    await expect(server.read(emojis)).resolves.toMatchObject([{ user: { id: guild.ownerId } }, { id: own.id }]);
    await expect(server.read(`${emojis}/${id}`)).resolves.toMatchObject({ user: { id: guild.ownerId } });
});

test("the bot always gets the creator of its application's emoji", async () => {
    const server = new FakeServer();
    const { applicationId, bot } = server.world;
    const { id } = server.world.addEmoji(applicationId, { name: 'party' });
    const emoji = await server.read(`/applications/${applicationId}/emojis/${id}`);
    expect(emoji).toMatchObject({ user: { id: bot.id } });
});

test("a gateway event doesn't have the creator of an emoji", () => {
    const { guild, world } = new FakeServer();
    const events: object[] = [];
    world.onEvent((_event, data) => events.push(data));
    const { id } = world.addEmoji(guild.id, { name: 'party' });

    expect(events).toMatchObject([{ emojis: [{ id }] }]);
    expect(events).not.toHaveProperty('0.emojis.0.user');
    expect(guildPayload(world, guild)).not.toHaveProperty('emojis.0.user');
});
