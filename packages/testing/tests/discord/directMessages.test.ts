import { RESTJSONErrorCodes } from 'discord-api-types/v10';
import { expect, test } from 'vitest';

import { FakeServer } from './fakeDiscord';

async function sendDm(server: FakeServer, userId: string): ReturnType<FakeServer['call']> {
    const { id } = await server.call('POST', '/users/@me/channels', { recipient_id: userId });
    return server.call('POST', `/channels/${id}/messages`, { content: 'hi' });
}

test('the bot can message someone from its server until they leave', async () => {
    const server = new FakeServer();
    const { world, guild } = server;
    const bob = world.addMember(guild, world.addUser('bob'));
    await expect(sendDm(server, bob.user.id)).resolves.toMatchObject({ status: 200 });

    world.removeMember(guild, bob);
    await expect(sendDm(server, bob.user.id)).resolves.toMatchObject({
        code: RESTJSONErrorCodes.CannotSendMessagesToThisUserDueToHavingNoMutualGuilds
    });
});

test('the bot can message someone who installed it on their own account', async () => {
    const server = new FakeServer();
    const zed = server.world.addUser('zed');
    server.world.installs.add(zed.id);
    await expect(sendDm(server, zed.id)).resolves.toMatchObject({ status: 200 });
});

test("the bot cannot delete the other person's message in a DM", async () => {
    const server = new FakeServer();
    const { world, guild, discord } = server;
    const bob = world.addMember(guild, world.addUser('bob')).user;
    const { id: channelId } = await server.call('POST', '/users/@me/channels', { recipient_id: bob.id });
    const path = `/channels/${channelId}/messages`;
    // justified: the route answers with the new message
    const { id } = (await discord.act(bob, { method: 'POST', path, body: { content: 'hi' } })) as { id: string };

    await expect(server.call('DELETE', `${path}/${id}`)).resolves.toMatchObject({
        code: RESTJSONErrorCodes.CannotExecuteActionOnDMChannel
    });
});

test("nobody else can read or write in someone's DM with the bot", async () => {
    const server = new FakeServer();
    const { world, guild, discord } = server;
    const [bob, eve] = ['bob', 'eve'].map((name) => world.addMember(guild, world.addUser(name)).user);
    if (!bob || !eve) throw new Error('both of them are in the list');
    const path = `/channels/${world.dmWith(bob).id}/messages`;

    await expect(discord.act(bob, { method: 'GET', path })).resolves.toEqual([]);
    for (const call of [{ method: 'GET' }, { method: 'POST', body: { content: 'hi' } }] as const) {
        await expect(discord.act(eve, { ...call, path })).rejects.toMatchObject({
            code: RESTJSONErrorCodes.MissingAccess
        });
    }
});

test('the bot cannot message someone who turned direct messages off, or another bot', async () => {
    const server = new FakeServer();
    const { world, guild } = server;
    const bob = world.addMember(guild, world.addUser('bob')).user;
    const musicBot = world.addMember(guild, world.addUser('music', { bot: true })).user;
    world.closedDms.add(bob.id);
    for (const { id } of [bob, musicBot]) {
        await expect(sendDm(server, id)).resolves.toMatchObject({
            code: RESTJSONErrorCodes.CannotSendMessagesToThisUser
        });
    }
});
