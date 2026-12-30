import { GatewayDispatchEvents, GatewayIntentBits, RESTJSONErrorCodes } from 'discord-api-types/v10';
import { describe, expect, test } from 'vitest';

import { FakeServer } from './fakeDiscord';

import type { APIMessage } from 'discord-api-types/v10';

describe('a bot without the MessageContent intent', () => {
    async function read(content: string): Promise<{ server: FakeServer; message: APIMessage }> {
        const server = new FakeServer({ intents: GatewayIntentBits.GuildMessages });
        const { world, guild, general } = server;
        const bob = world.addMember(guild, world.addUser('bob')).user;
        const channel = world.channel(general);
        const { data } = server.discord.messages.post({ channel, author: bob, body: { content } });
        const body = await server.read(`/channels/${general}/messages/${data.id}`);
        // justified: the fake answers with a message
        return { server, message: body as APIMessage };
    }

    test('gets an empty message from someone else', async () => {
        const { message } = await read('hello');
        expect(message).toMatchObject({ content: '', author: { username: 'bob' } });
    });

    test('gets the text of a message that mentions it', async () => {
        const { message } = await read('hello <@1195232619718254663>');
        expect(message.content).toContain('hello');
    });

    test('gets an empty message inside a reply to that message', async () => {
        const { server, message } = await read('hello');
        const { world, general } = server;
        const reply = server.discord.messages.post({
            channel: world.channel(general),
            author: world.bot,
            body: { content: 'hi', message_reference: { message_id: message.id } }
        });
        await expect(server.read(`/channels/${general}/messages/${reply.data.id}`)).resolves.toMatchObject({
            content: 'hi',
            referenced_message: { content: '' }
        });
    });
});

test('a bot without the GuildMembers intent only gets thread member updates about itself', () => {
    const { world } = new FakeServer({ intents: GatewayIntentBits.Guilds });
    const hears = (change: object): boolean =>
        world.intents.pass(GatewayDispatchEvents.ThreadMembersUpdate, { guild_id: '1', ...change }) !== undefined;

    expect(hears({ added_members: [{ user_id: '1' }] })).toBe(false);
    expect(hears({ removed_member_ids: ['1'] })).toBe(false);
    expect(hears({ added_members: [{ user_id: world.bot.id }] })).toBe(true);
    expect(hears({ removed_member_ids: [world.bot.id] })).toBe(true);
});

test('listing members needs the GuildMembers intent', async () => {
    const without = new FakeServer({ intents: 0 });
    await expect(without.call('GET', `/guilds/${without.guild.id}/members`)).resolves.toMatchObject({
        code: RESTJSONErrorCodes.MissingAccess
    });
    const withIntent = new FakeServer({ intents: GatewayIntentBits.GuildMembers });
    await expect(withIntent.call('GET', `/guilds/${withIntent.guild.id}/members`)).resolves.toMatchObject({
        status: 200
    });
});
