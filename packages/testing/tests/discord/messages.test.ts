import { ButtonStyle, ChannelType, ComponentType, MessageFlags, RESTJSONErrorCodes } from 'discord-api-types/v10';
import { omit } from 'es-toolkit/object/omit';
import { describe, expect, test } from 'vitest';

import { bitsOf } from '#src/discord/permissions';

import { FakeServer } from './fakeDiscord';

import type { APIMessage } from 'discord-api-types/v10';

const MIB = 1024 * 1024;

function upload(...sizes: number[]): FormData {
    const form = new FormData();
    for (const [index, size] of sizes.entries()) form.set(`files[${String(index)}]`, new File(['a'.repeat(size)], 'a'));
    return form;
}

test('a message holds 10 files, and each one and the request have a size limit', async () => {
    const server = new FakeServer();
    const send = async (body: FormData): Promise<number> => {
        const url = `https://discord.com/api/v10/channels/${server.general}/messages`;
        const { status } = await server.discord.fetch(url, { method: 'POST', body });
        return status;
    };
    await expect(send(upload(...Array.from({ length: 10 }, () => 1)))).resolves.toBe(200);
    await expect(send(upload(...Array.from({ length: 11 }, () => 1)))).resolves.toBe(400);
    await expect(send(upload(20 * MIB))).resolves.toBe(200);
    await expect(send(upload(21 * MIB))).resolves.toBe(413);
    await expect(send(upload(13 * MIB, 13 * MIB))).resolves.toBe(413);
});

test('a misspelled field is an error', async () => {
    const server = new FakeServer();
    const send = server.call('POST', `/channels/${server.general}/messages`, { content: 'a', embed: [] });
    await expect(send).rejects.toThrow(/embed\b/);
});

describe('a nested field that is null works like a missing field', () => {
    const user = { type: ComponentType.UserSelect, custom_id: 'user' };
    const channel = { type: ComponentType.ChannelSelect, custom_id: 'channel' };
    const text = { type: ComponentType.StringSelect, custom_id: 'text' };
    const option = { label: 'a', value: 'a', default: true };
    const button = { type: ComponentType.Button, style: ButtonStyle.Primary, custom_id: 'a', label: 'a' };
    const link = { type: ComponentType.Button, style: ButtonStyle.Link, label: 'a', url: 'https://seedcord.org' };
    const premium = { type: ComponentType.Button, style: ButtonStyle.Premium, sku_id: '1195232619718254663' };
    const inRow = (...components: object[]): object => ({
        components: [{ type: ComponentType.ActionRow, components }]
    });
    const limits = { min_values: null, max_values: null };

    test.for([
        ['a select menu', inRow({ ...user, ...limits, default_values: null, placeholder: null }), inRow(user)],
        ['the channel types of a menu', inRow({ ...channel, channel_types: null }), inRow(channel)],
        [
            'the limits of a menu with a default',
            inRow({ ...text, ...limits, options: [{ ...option, description: null, emoji: null }] }),
            inRow({ ...text, options: [option] })
        ],
        ['a button', inRow({ ...button, url: null, sku_id: null, emoji: null }), inRow(button)],
        ['two links', inRow({ ...link, custom_id: null }, { ...link, custom_id: null }), inRow(link, link)],
        ['a premium button', inRow({ ...premium, custom_id: null, url: null, label: null }), inRow(premium)],
        [
            'an embed',
            { embeds: [{ title: 'a', description: null, fields: null, footer: null, image: null }] },
            { embeds: [{ title: 'a' }] }
        ],
        [
            'the allowed mentions',
            { content: '<@1195232619718254663>', allowed_mentions: { users: null, parse: null, roles: null } },
            { content: '<@1195232619718254663>', allowed_mentions: {} }
        ]
    ] as const)('in %s', async ([, withNull, without]) => {
        const server = new FakeServer();
        const messages = `/channels/${server.general}/messages`;
        const sent = async (body: object): Promise<object> => {
            const { id } = await server.call('POST', messages, body);
            // justified: the route returns a message
            return omit((await server.read(`${messages}/${id}`)) as APIMessage, ['id', 'timestamp']);
        };
        expect(await sent(withNull)).toEqual(await sent(without));

        const { id } = await server.call('POST', messages, { content: 'a' });
        await expect(server.call('PATCH', `${messages}/${id}`, withNull)).resolves.toMatchObject({ status: 200 });
    });

    test('in a forum post, and in a message from a webhook', async () => {
        const server = new FakeServer();
        server.grant('ManageWebhooks');
        const body = inRow({ ...user, default_values: null });
        const forum = server.world.addChannel(server.guild, 'help', ChannelType.GuildForum);
        const post = { name: 'a', message: body };
        await expect(server.call('POST', `/channels/${forum.id}/threads`, post)).resolves.toMatchObject({
            status: 201
        });

        const send = async (channel: string): ReturnType<FakeServer['call']> => {
            const { id } = await server.call('POST', `/channels/${channel}/webhooks`, { name: 'logs' });
            const { token = '' } = server.world.webhooks.get(id) ?? {};
            return server.call('POST', `/webhooks/${id}/${token}?wait=true`, { ...body, thread_name: null });
        };
        await expect(send(server.general)).resolves.toMatchObject({ status: 200 });
        await expect(send(forum.id)).resolves.toMatchObject({
            code: RESTJSONErrorCodes.WebhooksPostedToForumChannelsMustHaveAThreadNameOrThreadId
        });
    });

    test('but null still clears the content in an edit', async () => {
        const server = new FakeServer();
        const messages = `/channels/${server.general}/messages`;
        const { id } = await server.call('POST', messages, { content: 'a', embeds: [{ title: 'a' }] });
        await server.call('PATCH', `${messages}/${id}`, { content: null });
        await expect(server.read(`${messages}/${id}`)).resolves.toMatchObject({
            content: '',
            embeds: [{ title: 'a' }]
        });
    });
});

test('enforce_nonce without a nonce sends every message', async () => {
    const server = new FakeServer();
    const send = (): ReturnType<FakeServer['call']> =>
        server.call('POST', `/channels/${server.general}/messages`, { content: 'a', enforce_nonce: true });
    const first = await send();
    await expect(send()).resolves.not.toMatchObject({ id: first.id });
});

test('enforce_nonce only looks at messages from the same author', async () => {
    const server = new FakeServer();
    const { user } = server.world.addMember(server.guild, server.world.addUser('alice'));
    const path = `/channels/${server.general}/messages`;
    const body = { content: 'a', nonce: 'same', enforce_nonce: true };
    await server.discord.act(user, { method: 'POST', path, body });
    await server.call('POST', path, body);
    await server.call('POST', path, body);
    await expect(server.read(path)).resolves.toMatchObject([
        { author: { id: server.world.bot.id } },
        { author: { id: user.id } }
    ]);
});

describe('a custom emoji from a server that the bot is not in', () => {
    const EMOJI_ID = '1195232619718254663';

    test('is refused in a button', async () => {
        const server = new FakeServer();
        const button = { type: ComponentType.Button, style: ButtonStyle.Primary, custom_id: 'a' };
        const send = (id: string | null): ReturnType<FakeServer['call']> =>
            server.call('POST', `/channels/${server.general}/messages`, {
                components: [
                    { type: ComponentType.ActionRow, components: [{ ...button, emoji: { id, name: 'party' } }] }
                ]
            });
        await expect(send(EMOJI_ID)).resolves.toMatchObject({ code: RESTJSONErrorCodes.InvalidFormBodyOrContentType });
        const { id } = server.world.addEmoji(server.guild.id, { name: 'party' });
        await expect(send(id)).resolves.toMatchObject({ status: 200 });
    });

    test('is refused as a reaction', async () => {
        const server = new FakeServer();
        const messages = `/channels/${server.general}/messages`;
        const { id } = await server.call('POST', messages, { content: 'a' });
        await expect(server.call('PUT', `${messages}/${id}/reactions/party:${EMOJI_ID}/@me`)).resolves.toMatchObject({
            code: RESTJSONErrorCodes.UnknownEmoji
        });
    });
});

describe('reactions', () => {
    test('can use an animated emoji, with or without its prefix', async () => {
        const server = new FakeServer();
        const { world, guild, general } = server;
        const { id: emoji } = world.addEmoji(guild.id, { name: 'party', animated: true });
        const { id } = await server.call('POST', `/channels/${general}/messages`, { content: 'a' });
        const reactions = `/channels/${general}/messages/${id}/reactions`;

        await expect(server.call('PUT', `${reactions}/a:party:${emoji}/@me`)).resolves.toMatchObject({ status: 204 });
        await expect(server.read(`${reactions}/party:${emoji}`)).resolves.toMatchObject([{ id: world.bot.id }]);
        await expect(server.read(`/channels/${general}/messages/${id}`)).resolves.toMatchObject({
            reactions: [{ emoji: { id: emoji, name: 'party', animated: true } }]
        });
    });

    const thumbsUpOn = ({ data }: { readonly data: APIMessage }): string =>
        `/channels/${data.channel_id}/messages/${data.id}/reactions/${encodeURIComponent('👍')}`;

    test('reach the bot with the member who reacted', async () => {
        const { discord, world, guild, general } = new FakeServer();
        const alice = world.addMember(guild, world.addUser('alice')).user;
        const message = discord.messages.post({
            channel: world.channel(general),
            author: world.bot,
            body: { content: 'a' }
        });
        const heard: object[] = [];
        world.onEvent((_event, data) => heard.push(data));

        await discord.act(alice, { method: 'PUT', path: `${thumbsUpOn(message)}/@me` });
        expect(heard).toMatchObject([{ user_id: alice.id, member: { user: { id: alice.id } } }]);
    });

    test('come in pages of users', async () => {
        const server = new FakeServer();
        const { discord, world, guild, general } = server;
        const message = discord.messages.post({
            channel: world.channel(general),
            author: world.bot,
            body: { content: 'a' }
        });
        const path = thumbsUpOn(message);
        const ids: string[] = [];
        for (let index = 0; index < 30; index += 1) {
            const { user } = world.addMember(guild, world.addUser(`user-${String(index)}`));
            await discord.act(user, { method: 'PUT', path: `${path}/@me` });
            ids.push(user.id);
        }

        const idsOf = (query: string): Promise<string[]> => server.idsAt(`${path}?${query}`);
        await expect(idsOf('')).resolves.toEqual(ids.slice(0, 25));
        await expect(idsOf(`limit=100&after=${ids[24] ?? ''}`)).resolves.toEqual(ids.slice(25));
    });
});

test('pins come in pages, with the newest pin first', async () => {
    const server = new FakeServer();
    const ids: string[] = [];
    for (const content of ['a', 'b', 'c']) {
        const { id } = await server.call('POST', `/channels/${server.general}/messages`, { content });
        ids.push(id);
    }
    const [first = '', second = '', third = ''] = ids;
    for (const [id, day] of [
        [second, 1],
        [third, 2],
        [first, 3]
    ] as const) {
        const message = server.world.messages.get(id);
        if (message) message.pinnedAt = new Date(Date.UTC(2026, 0, day)).toISOString();
    }
    const pins = (query: string): Promise<unknown> => server.read(`/channels/${server.general}/messages/pins${query}`);

    await expect(pins('')).resolves.toMatchObject({
        items: [first, third, second].map((id) => ({ message: { id } })),
        has_more: false
    });
    await expect(pins('?limit=1')).resolves.toMatchObject({ items: [{ message: { id: first } }], has_more: true });
    await expect(pins('?before=2026-01-02T00:00:00.000Z')).resolves.toMatchObject({
        items: [{ message: { id: second } }]
    });
});

test("messages and pins come back empty when the bot can't read the history", async () => {
    const server = new FakeServer();
    const channel = server.world.channel(server.general);
    await server.call('POST', `/channels/${channel.id}/messages`, { content: 'a' });
    const deny = String(bitsOf(['ReadMessageHistory']));
    channel.permission_overwrites = [{ id: server.guild.id, type: 0, allow: '0', deny }];
    const botRole = server.world.role(server.guild, server.guild.personalRoles.get(server.world.bot.id) ?? '');
    botRole.permissions = String(bitsOf(['ViewChannel', 'SendMessages']));

    await expect(server.read(`/channels/${channel.id}/messages`)).resolves.toEqual([]);
    await expect(server.read(`/channels/${channel.id}/messages/pins`)).resolves.toMatchObject({ items: [] });
});

test("the bot can only change the flags of someone else's message", async () => {
    const server = new FakeServer();
    const { world, guild, general } = server;
    const { user: author } = world.addMember(guild, world.addUser('alice'));
    const { data } = server.discord.messages.post({ channel: world.channel(general), author, body: { content: 'a' } });
    const edit = (body: object): ReturnType<FakeServer['call']> =>
        server.call('PATCH', `/channels/${general}/messages/${data.id}`, body);
    const flags = MessageFlags.SuppressEmbeds;

    await expect(edit({ flags })).resolves.toMatchObject({ status: 403 });
    server.grant('ManageMessages');
    await expect(edit({ flags, tts: false })).resolves.toMatchObject({ status: 200 });
    await expect(edit({ flags, content: 'b' })).resolves.toMatchObject({
        code: RESTJSONErrorCodes.CannotEditMessageAuthoredByAnotherUser
    });
    expect(data).toMatchObject({ flags, content: 'a' });
});

test('a role only gets pinged if it is mentionable or the bot can mention everyone', async () => {
    const server = new FakeServer();
    const role = server.world.addRole(server.guild, { name: 'staff', permissions: 0n });
    const pinged = async (): Promise<unknown> => {
        const { id } = await server.call('POST', `/channels/${server.general}/messages`, { content: `<@&${role.id}>` });
        return server.world.messages.get(id)?.data.mention_roles;
    };

    await expect(pinged()).resolves.toEqual([]);
    role.mentionable = true;
    await expect(pinged()).resolves.toEqual([role.id]);
    role.mentionable = false;
    server.grant('MentionEveryone');
    await expect(pinged()).resolves.toEqual([role.id]);
});

test("a ban deletes the member's recent messages when the bot asks for it", async () => {
    const server = new FakeServer();
    server.grant('BanMembers');
    const { world, guild } = server;
    const bob = world.addMember(guild, world.addUser('bob')).user;
    const channel = world.channel(server.general);
    server.discord.messages.post({ channel, author: bob, body: { content: 'spam' } });
    await server.call('POST', `/channels/${server.general}/messages`, { content: 'hello' });

    await server.call('PUT', `/guilds/${guild.id}/bans/${bob.id}`, { delete_message_seconds: 60 });
    expect(world.messagesIn(channel).map(({ data }) => data.content)).toEqual(['hello']);
});
