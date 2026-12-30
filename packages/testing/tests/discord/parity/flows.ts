import { MessageFlags } from 'discord-api-types/v10';

import { channelFlows } from './channelFlows';
import { commandFlows } from './commandFlows';
import { componentFlows } from './componentFlows';
import { fileFlows } from './fileFlows';
import { mentionFlows } from './mentionFlows';

import type { Ids } from './refusals';

type AnsweredId = string;
export type Step = (method: string, path: string, body?: object, file?: File) => Promise<AnsweredId>;
export type Flow = (step: Step, ids: Ids) => Promise<unknown>;

const V2 = MessageFlags.IsComponentsV2;
const THUMBS_UP = encodeURIComponent('👍');

export const flows: Record<string, Flow> = {
    ...channelFlows,
    ...commandFlows,
    ...componentFlows,
    ...fileFlows,
    ...mentionFlows,
    'a message and its edits': async (step, { channel }) => {
        const messages = `/channels/${channel}/messages`;
        const id = await step('POST', messages, { content: 'hello' });
        await step('PATCH', `${messages}/${id}`, { content: 'changed' });
        await step('PATCH', `${messages}/${id}`, {
            embeds: [{ title: 'a', color: 1, fields: [{ name: 'a', value: 'b' }] }]
        });
        await step('PATCH', `${messages}/${id}`, { content: '', embeds: [] });
        await step('GET', `${messages}/${id}`);
        await step('DELETE', `${messages}/${id}`);
        await step('GET', `${messages}/${id}`);
    },
    'a reply': async (step, { channel }) => {
        const messages = `/channels/${channel}/messages`;
        const id = await step('POST', messages, { content: 'first' });
        await step('POST', messages, { content: 'reply', message_reference: { message_id: id } });
        await step('DELETE', `${messages}/${id}`);
        await step('POST', messages, { content: 'late', message_reference: { message_id: id } });
        await step('POST', messages, {
            content: 'late',
            message_reference: { message_id: id, fail_if_not_exists: false }
        });
    },
    'an empty message': async (step, { channel }) => {
        await step('POST', `/channels/${channel}/messages`, {});
        await step('POST', `/channels/${channel}/messages`, { content: '   ' });
        await step('POST', `/channels/${channel}/messages`, { embeds: [{}] });
    },
    'text that Discord trims': async (step, { channel }) => {
        await step('POST', `/channels/${channel}/messages`, { content: '  padded \n' });
        await step('POST', `/channels/${channel}/messages`, {
            embeds: [
                {
                    title: ' a ',
                    description: ' b ',
                    fields: [{ name: ' c ', value: ' ', inline: true }],
                    footer: { text: ' d ' },
                    author: { name: ' e ' }
                }
            ]
        });
        await step('POST', `/channels/${channel}/messages`, { flags: V2, components: [{ type: 10, content: ' a ' }] });
    },
    'the messages of a channel': async (step, { channel }) => {
        const messages = `/channels/${channel}/messages`;
        const [first, second] = [
            await step('POST', messages, { content: 'one' }),
            await step('POST', messages, { content: 'two' })
        ];
        await step('GET', `${messages}?limit=2`);
        await step('GET', `${messages}?limit=1&before=${second}`);
        await step('GET', `${messages}?limit=0`);
        await step('POST', `${messages}/bulk-delete`, { messages: [first, second] });
        await step('GET', `${messages}/${first}`);
    },
    'the messages around another one': async (step, { channel }) => {
        const messages = `/channels/${channel}/messages`;
        const texts = ['one', 'two', 'three', 'four', 'five'];
        const ids = await Array.fromAsync(texts, (content) => step('POST', messages, { content }));
        for (const limit of [1, 2, 3, 4])
            await step('GET', `${messages}?limit=${String(limit)}&around=${ids[2] ?? ''}`);
    },
    'a forwarded message': async (step, { channel }) => {
        const messages = `/channels/${channel}/messages`;
        const id = await step('POST', messages, { content: 'first', embeds: [{ title: 'a' }] });
        const forward = { type: 1, message_id: id, channel_id: channel };
        await step('POST', messages, { message_reference: forward });
        await step('POST', messages, { content: 'a', message_reference: forward });
        await step('POST', messages, { message_reference: { ...forward, channel_id: undefined } });
        await step('POST', messages, { message_reference: { ...forward, message_id: channel } });
    },
    'moving a channel into a category': async (step, { guild }) => {
        const channels = `/guilds/${guild}/channels`;
        const hidden = { id: guild, type: 0, deny: String(1 << 10) };
        const category = await step('POST', channels, {
            name: 'testing-parity',
            type: 4,
            permission_overwrites: [{ ...hidden, deny: String((1 << 10) | (1 << 11)) }]
        });
        const channel = await step('POST', channels, { name: 'testing-parity', permission_overwrites: [hidden] });
        // discord.js sends lock_permissions here although Discord only reads it on PATCH /guilds/:guild/channels
        await step('PATCH', `/channels/${channel}`, { parent_id: category, lock_permissions: true });
    },
    reactions: async (step, { channel }) => {
        const message = `/channels/${channel}/messages/${await step('POST', `/channels/${channel}/messages`, { content: 'a' })}`;
        await step('PUT', `${message}/reactions/${THUMBS_UP}/@me`);
        await step('PUT', `${message}/reactions/${THUMBS_UP}/@me`);
        await step('PUT', `${message}/reactions/nope/@me`);
        await step('GET', `${message}/reactions/${THUMBS_UP}`);
        await step('GET', message);
        await step('DELETE', `${message}/reactions/${THUMBS_UP}/@me`);
        await step('DELETE', `${message}/reactions/${THUMBS_UP}/@me`);
        await step('GET', message);
        await step('DELETE', `${message}/reactions`);
    },
    pins: async (step, { channel }) => {
        const id = await step('POST', `/channels/${channel}/messages`, { content: 'a' });
        await step('PUT', `/channels/${channel}/messages/pins/${id}`);
        await step('GET', `/channels/${channel}/messages/pins`);
        await step('GET', `/channels/${channel}/messages?limit=1`);
        await step('DELETE', `/channels/${channel}/messages/pins/${id}`);
        await step('GET', `/channels/${channel}/messages/pins`);
    },
    threads: async (step, { channel }) => {
        const message = await step('POST', `/channels/${channel}/messages`, { content: 'a' });
        const start = `/channels/${channel}/messages/${message}/threads`;
        const thread = await step('POST', start, { name: 'From a message' });
        await step('POST', start, { name: 'Again' });
        await step('GET', `/channels/${channel}/messages/${message}`);
        await step('POST', `/channels/${thread}/messages`, { content: 'inside' });
        await step('GET', `/channels/${thread}`);
        await step('PATCH', `/channels/${thread}`, { archived: true, locked: true });
        await step('POST', `/channels/${thread}/messages`, { content: 'wakes it' });
        await step('GET', `/channels/${thread}`);
        await step('GET', `/channels/${thread}/messages`);
        await step('GET', `/channels/${thread}/thread-members`);
        await step('DELETE', `/channels/${thread}`);
        await step('GET', `/channels/${channel}/messages/${message}`);
        await step('POST', `/channels/${channel}/threads`, { name: 'Private by default' });
        await step('POST', `/channels/${channel}/threads`, { name: 'Public', type: 11, auto_archive_duration: 60 });
    },
    'an archived thread': async (step, { channel }) => {
        const thread = `/channels/${await step('POST', `/channels/${channel}/threads`, { name: 'a', type: 11 })}`;
        const message = `${thread}/messages/${await step('POST', `${thread}/messages`, { content: 'a' })}`;
        await step('PATCH', thread, { archived: true });
        await step('PATCH', message, { content: 'b' });
        await step('PUT', `${message}/reactions/${THUMBS_UP}/@me`);
        await step('DELETE', message);
        await step('PATCH', thread, { name: 'b' });
        await step('PATCH', thread, { name: 'b', archived: false });
        await step('PATCH', message, { content: 'b' });
        await step('PATCH', thread, { archived: true });
        await step('DELETE', `${thread}/thread-members/@me`);
        await step('POST', `${thread}/messages`, { content: 'c' });
        await step('GET', thread);
    },
    'the archived threads of a channel': async (step, { channel }) => {
        const threads = `/channels/${channel}/threads`;
        const archived: string[] = [];
        for (const type of [11, 11, 12]) {
            const thread = await step('POST', threads, { name: 'a', type });
            await step('PATCH', `/channels/${thread}`, { archived: true });
            archived.push(thread);
        }
        await step('POST', threads, { name: 'open', type: 11 });
        await step('GET', `${threads}/archived/public?limit=2`);
        await step('GET', `${threads}/archived/public?limit=2&before=2020-01-01T00:00:00.000Z`);
        await step('GET', `${threads}/archived/private`);
        await step('GET', `/channels/${channel}/users/@me/threads/archived/private`);
        for (const thread of archived) await step('DELETE', `/channels/${thread}`);
    },
    'publishing in a text channel': async (step, { channel }) => {
        const messages = `/channels/${channel}/messages`;
        await step('POST', `${messages}/${await step('POST', messages, { content: 'a' })}/crosspost`);
    },
    'channels in another order': async (step, { guild, channel }) => {
        const channels = `/guilds/${guild}/channels`;
        await step('PATCH', channels, [{ id: '100000000000000001', position: 1 }]);
        await step('PATCH', channels, [{ id: channel, position: -1 }]);
    },
    'a thread in a voice channel': async (step, { guild }) => {
        const voice = await step('POST', `/guilds/${guild}/channels`, {
            name: 'testing-parity',
            type: 2,
            permission_overwrites: [{ id: guild, type: 0, deny: String(1 << 10) }]
        });
        await step('POST', `/channels/${voice}/threads`, { name: 'a', type: 11 });
    },
    'component ids': async (step, { channel }) => {
        const display = { type: 10, content: 'a' };
        await step('POST', `/channels/${channel}/messages`, {
            flags: V2,
            components: [
                { ...display, id: 5 },
                { ...display, id: 5 }
            ]
        });
        await step('POST', `/channels/${channel}/messages`, {
            flags: V2,
            components: [display, { ...display, id: 1 }, display]
        });
    },
    'a reply to a system message': async (step, { channel }) => {
        const messages = `/channels/${channel}/messages`;
        const id = await step('POST', messages, { content: 'a' });
        await step('PUT', `${messages}/pins/${id}`);
        const notice = await step('GET', `${messages}?limit=1`);
        await step('POST', messages, { content: 'a', message_reference: { message_id: notice } });
    },
    'the most reactions': async (step, { channel, application }) => {
        const messages = `/channels/${channel}/messages`;
        const message = `${messages}/${await step('POST', messages, { content: 'a' })}`;
        for (const emoji of '😀😁😂😃😄😅😆😇😈😉😊😋😌😍😎😏😐😑😒😓😔') {
            await step('PUT', `${message}/reactions/${encodeURIComponent(emoji)}/@me`);
        }
        await step('PUT', `${message}/reactions/nope:${application}/@me`);
    },
    'fields that a route ignores': async (step, { channel }) => {
        const message = await step('POST', `/channels/${channel}/messages`, { content: 'a', username: 'b' });
        await step('PATCH', `/channels/${channel}/messages/${message}`, { content: 'c', username: 'b' });
        // discord.js sends the type here too
        await step('POST', `/channels/${channel}/messages/${message}/threads`, { name: 'd', type: 11 });
    },
    'the most webhooks': async (step, { channel }) => {
        const made: string[] = [];
        for (let index = 0; index <= 15; index += 1) {
            made.push(await step('POST', `/channels/${channel}/webhooks`, { name: 'testing-parity' }));
        }
        for (const id of made.filter(Boolean)) await step('DELETE', `/webhooks/${id}`);
    },
    channels: async (step, { guild }) => {
        const channels = `/guilds/${guild}/channels`;
        const hidden = [{ id: guild, type: 0, deny: String(1 << 10) }];
        const category = await step('POST', channels, {
            name: 'testing-parity',
            type: 4,
            permission_overwrites: hidden
        });
        const text = await step('POST', channels, { name: 'Testing Parity', parent_id: category, topic: 'a' });
        await step('POST', channels, { name: 'Testing Parity', type: 2, parent_id: category });
        await step('POST', channels, { name: 'testing-parity', type: 15, parent_id: category });
        await step('PATCH', `/channels/${text}`, {
            name: 'Other Name',
            topic: null,
            rate_limit_per_user: 5,
            nsfw: true
        });
        await step('PUT', `/channels/${text}/permissions/${guild}`, { type: 0, allow: '2048', deny: '1024' });
        await step('GET', `/channels/${text}`);
        await step('DELETE', `/channels/${text}/permissions/${guild}`);
        await step('POST', `/channels/${text}/typing`);
        await step('DELETE', `/channels/${text}`);
        await step('GET', `/channels/${text}`);
    },
    roles: async (step, { guild, application }) => {
        const roles = `/guilds/${guild}/roles`;
        const role = await step('POST', roles, { name: 'testing-parity', permissions: '0', color: 255 });
        await step('POST', roles, { permissions: '0' });
        await step('PATCH', `${roles}/${role}`, { name: 'testing-parity 2', hoist: true });
        await step('GET', `${roles}/${role}`);
        await step('PUT', `/guilds/${guild}/members/${application}/roles/${role}`);
        await step('DELETE', `/guilds/${guild}/members/${application}/roles/${role}`);
        await step('PATCH', `/guilds/${guild}/members/@me`, { nick: 'testing-parity' });
        await step('PATCH', `/guilds/${guild}/members/@me`, { nick: null });
        await step('DELETE', `${roles}/${role}`);
        await step('DELETE', `${roles}/${guild}`);
    },
    webhooks: async (step, { channel }) => {
        const webhook = await step('POST', `/channels/${channel}/webhooks`, { name: 'testing-parity' });
        await step('GET', `/webhooks/${webhook}`);
        await step('POST', `/channels/${channel}/webhooks`, { name: 'discord' });
        await step('GET', `/webhooks/${webhook}/wrong`);
        await step('PATCH', `/webhooks/${webhook}`, { name: 'testing-parity 2' });
        await step('DELETE', `/webhooks/${webhook}`);
        await step('GET', `/webhooks/${webhook}`);
    },
    'a forum post': async (step, { guild }) => {
        const hidden = [{ id: guild, type: 0, deny: String(1 << 10) }];
        const forum = await step('POST', `/guilds/${guild}/channels`, {
            name: 'testing-parity',
            type: 15,
            permission_overwrites: hidden,
            available_tags: [{ name: 'a' }]
        });
        await step('POST', `/channels/${forum}/threads`, { name: 'No message' });
        const post = await step('POST', `/channels/${forum}/threads`, {
            name: 'A post',
            message: { content: 'first' }
        });
        await step('GET', `/channels/${post}/messages/${post}`);
        await step('POST', `/channels/${post}/messages`, { content: 'second' });
        await step('GET', `/channels/${post}`);
        await step('POST', `/channels/${forum}/messages`, { content: 'a' });
    },
    "a forum's defaults": async (step, { guild }) => {
        const forum = await step('POST', `/guilds/${guild}/channels`, {
            name: 'testing-parity',
            type: 15,
            permission_overwrites: [{ id: guild, type: 0, deny: String(1 << 10) }],
            default_auto_archive_duration: 60,
            default_forum_layout: 1,
            default_reaction_emoji: { emoji_name: '👍' },
            default_sort_order: 1,
            default_thread_rate_limit_per_user: 10
        });
        await step('POST', `/channels/${forum}/threads`, { name: 'A post', message: { content: 'first' } });
        await step('PATCH', `/channels/${forum}`, { default_reaction_emoji: null, default_sort_order: null });
        const text = await step('POST', `/guilds/${guild}/channels`, {
            name: 'testing-parity',
            permission_overwrites: [{ id: guild, type: 0, deny: String(1 << 10) }],
            default_auto_archive_duration: 60,
            default_thread_rate_limit_per_user: 10
        });
        await step('POST', `/channels/${text}/threads`, { name: 'A thread', type: 11 });
    },
    'a poll': async (step, { channel }) => {
        const messages = `/channels/${channel}/messages`;
        await step('POST', messages, {
            poll: { question: { text: 'a' }, answers: [{ poll_media: { text: 'b' } }, { poll_media: { text: 'c' } }] }
        });
    },
    'editing a message that only has a poll': async (step, { channel }) => {
        const messages = `/channels/${channel}/messages`;
        const id = await step('POST', messages, {
            poll: { question: { text: 'a' }, answers: [{ poll_media: { text: 'b' } }, { poll_media: { text: 'c' } }] }
        });
        await step('PATCH', `${messages}/${id}`, { flags: 1 << 2 });
        await step('PATCH', `${messages}/${id}`, { content: '' });
    },
    'editing a message with flags of the wrong type': async (step, { channel }) => {
        const messages = `/channels/${channel}/messages`;
        const id = await step('POST', messages, { content: 'a' });
        for (const flags of ['a', {}, null]) await step('PATCH', `${messages}/${id}`, { flags });
    },
    invites: async (step, { channel }) => {
        await step('POST', `/channels/${channel}/invites`, { max_age: 60, max_uses: 1, unique: true });
        await step('GET', `/channels/${channel}/invites`);
        await step('GET', '/invites/testing-parity-unknown');
        await step('DELETE', '/invites/testing-parity-unknown');
    }
};
