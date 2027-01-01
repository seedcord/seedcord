import type { Flow } from './flows';

const VIEW_CHANNEL = 1 << 10;
const SEND_MESSAGES = 1 << 11;
const PINNED = 1 << 1;
const REQUIRE_TAG = 1 << 4;

const privateIn = (guild: string, deny = VIEW_CHANNEL): object => ({
    name: 'testing-parity',
    permission_overwrites: [{ id: guild, type: 0, deny: String(deny) }]
});

export const channelFlows: Record<string, Flow> = {
    'the limits of a channel': async (step, { guild }) => {
        const channel = await step('POST', `/guilds/${guild}/channels`, privateIn(guild));
        await step('POST', `/guilds/${guild}/channels`, { ...privateIn(guild), type: 2, user_limit: 100 });
        await step('PATCH', `/channels/${channel}`, { topic: 'a'.repeat(1025) });
        await step('PATCH', `/channels/${channel}`, { rate_limit_per_user: 21_601 });
        await step('PATCH', `/channels/${channel}`, { type: 2 });
        await step('POST', `/guilds/${guild}/channels`, { ...privateIn(guild), type: 15, topic: 'a'.repeat(1025) });
    },
    'the characters in the name of a channel': async (step, { guild }) => {
        const names = [
            "A  b!c?d.e_f'g",
            'a--b - c',
            '-a- (b) [c]',
            'ünï ✅ 日本',
            'a/b\\c#d@e:f',
            'a,b&c+d=e*f$g%h^i~j`k"l|m<n>;o{p}'
        ];
        for (const name of [...names, '!!!', 'a-', 'a !', '~a~', '_a_']) {
            await step('POST', `/guilds/${guild}/channels`, { ...privateIn(guild), name });
        }
    },
    'the spaces in a name': async (step, { guild }) => {
        const channel = await step('POST', `/guilds/${guild}/channels`, privateIn(guild));
        const voice = { ...privateIn(guild), type: 2 };
        for (const name of ['  a   b  ', '   ']) {
            const room = await step('POST', `/guilds/${guild}/channels`, { ...voice, name });
            if (room !== '') await step('PATCH', `/channels/${room}`, { name: '   ' });
            await step('POST', `/guilds/${guild}/channels`, { ...privateIn(guild), name });
            await step('POST', `/channels/${channel}/threads`, { name, type: 12 });
            await step('POST', `/guilds/${guild}/roles`, { name, permissions: '0' });
            await step('POST', `/channels/${channel}/webhooks`, { name });
            await step('PATCH', `/guilds/${guild}/members/@me`, { nick: name });
        }
        await step('PATCH', `/guilds/${guild}/members/@me`, { nick: null });
    },
    'the bitrate and the category of a channel': async (step, { guild }) => {
        const channels = `/guilds/${guild}/channels`;
        for (const bitrate of [7999, 96_001]) await step('POST', channels, { ...privateIn(guild), type: 2, bitrate });
        const text = await step('POST', channels, privateIn(guild));
        const other = await step('POST', channels, privateIn(guild));
        await step('POST', channels, { ...privateIn(guild), parent_id: text });
        await step('POST', channels, { ...privateIn(guild), parent_id: '100000000000000001' });
        await step('PATCH', `/channels/${other}`, { parent_id: text });
        await step('PATCH', channels, [{ id: other, parent_id: text }]);
    },
    'an invite that Discord made before': async (step, { guild }) => {
        const invites = `/channels/${await step('POST', `/guilds/${guild}/channels`, privateIn(guild))}/invites`;
        await step('POST', invites, { max_age: 604_801 });
        await step('POST', invites, { max_uses: 2 });
        await step('POST', invites, { max_uses: 2 });
        await step('POST', invites, { max_uses: 2, unique: true });
        await step('POST', invites, { max_uses: 3 });
    },
    'channels in a category that changes': async (step, { guild }) => {
        const channels = `/guilds/${guild}/channels`;
        const category = await step('POST', channels, { ...privateIn(guild), type: 4 });
        const inside = await step('POST', channels, {
            name: 'testing-parity',
            parent_id: category,
            permission_overwrites: []
        });
        await step('PATCH', `/channels/${category}`, privateIn(guild, VIEW_CHANNEL | SEND_MESSAGES));
        await step('GET', `/channels/${inside}`);
        await step('DELETE', `/channels/${category}`);
        await step('GET', `/channels/${inside}`);
    },
    'one overwrite of a category with synced channels': async (step, { guild }) => {
        const channels = `/guilds/${guild}/channels`;
        const category = await step('POST', channels, { ...privateIn(guild), type: 4 });
        const synced = await step('POST', channels, { ...privateIn(guild), parent_id: category });
        const changed = await step('POST', channels, {
            ...privateIn(guild, VIEW_CHANNEL | SEND_MESSAGES),
            parent_id: category
        });
        const role = await step('POST', `/guilds/${guild}/roles`, { name: 'testing-parity', permissions: '0' });
        const overwrite = `/channels/${category}/permissions/${role}`;
        await step('PUT', overwrite, { type: 0, deny: String(SEND_MESSAGES) });
        await step('GET', `/channels/${synced}`);
        await step('GET', `/channels/${changed}`);
        await step('DELETE', overwrite);
        await step('GET', `/channels/${synced}`);
        await step('PUT', overwrite, { type: 0, deny: String(SEND_MESSAGES) });
        await step('DELETE', `/guilds/${guild}/roles/${role}`);
        await step('GET', `/channels/${category}`);
        await step('GET', `/channels/${synced}`);
    },
    'a webhook, an invite, a message, and a thread in a category': async (step, { guild }) => {
        const category = await step('POST', `/guilds/${guild}/channels`, { ...privateIn(guild), type: 4 });
        await step('POST', `/channels/${category}/webhooks`, { name: 'testing-parity' });
        await step('POST', `/channels/${category}/invites`, {});
        await step('POST', `/channels/${category}/messages`, { content: 'a' });
        await step('POST', `/channels/${category}/threads`, { name: 'a', type: 11 });
    },
    'a webhook on a thread, and one that moves to a thread': async (step, { channel }) => {
        const thread = await step('POST', `/channels/${channel}/threads`, { name: 'a', type: 11 });
        await step('POST', `/channels/${thread}/webhooks`, { name: 'testing-parity' });
        await step('GET', `/channels/${thread}/webhooks`);
        const webhook = await step('POST', `/channels/${channel}/webhooks`, { name: 'testing-parity' });
        await step('PATCH', `/webhooks/${webhook}`, { channel_id: thread });
        await step('DELETE', `/webhooks/${webhook}`);
    },
    'a topic with more emojis than half its limit': async (step, { guild }) => {
        const channel = await step('POST', `/guilds/${guild}/channels`, privateIn(guild));
        await step('PATCH', `/channels/${channel}`, { topic: '😀'.repeat(600) });
        await step('PATCH', `/channels/${channel}`, { topic: '😀'.repeat(1025) });
    },
    'a category in a category, and a webhook that moves to one': async (step, { guild }) => {
        const channels = `/guilds/${guild}/channels`;
        const category = await step('POST', channels, { ...privateIn(guild), type: 4 });
        await step('POST', channels, { ...privateIn(guild), type: 4, parent_id: category });
        await step('PATCH', `/channels/${category}`, { parent_id: category });
        await step('PATCH', channels, [{ id: category, parent_id: category }]);
        await step('GET', `/channels/${category}`);
        const other = await step('POST', channels, { ...privateIn(guild), type: 4 });
        await step('PATCH', channels, [{ id: other, parent_id: category }]);
        await step('GET', `/channels/${other}`);
        const channel = await step('POST', channels, privateIn(guild));
        const webhook = await step('POST', `/channels/${channel}/webhooks`, { name: 'testing-parity' });
        await step('PATCH', `/webhooks/${webhook}`, { channel_id: category });
        await step('PATCH', `/webhooks/${webhook}`, { channel_id: '100000000000000001' });
        await step('PATCH', `/webhooks/${webhook}`, { channel_id: null });
    },
    'a channel that leaves its category and asks for the permissions of one': async (step, { guild }) => {
        const channels = `/guilds/${guild}/channels`;
        const category = await step('POST', channels, { ...privateIn(guild), type: 4 });
        const open = privateIn(guild, VIEW_CHANNEL | SEND_MESSAGES);
        const channel = await step('POST', channels, { ...open, parent_id: category });
        await step('PATCH', channels, [{ id: channel, parent_id: null, lock_permissions: true }]);
        await step('GET', `/channels/${channel}`);
    },
    'one request that moves several channels': async (step, { guild }) => {
        const channels = `/guilds/${guild}/channels`;
        const category = await step('POST', channels, { ...privateIn(guild), type: 4 });
        const first = await step('POST', channels, privateIn(guild));
        const second = await step('POST', channels, privateIn(guild));
        await step(
            'PATCH',
            channels,
            [first, second].map((id) => ({ id, parent_id: category }))
        );
        await step('GET', `/channels/${first}`);
        await step('PATCH', channels, [
            { id: first, parent_id: category },
            { id: first, position: 0 }
        ]);
        await step('GET', `/channels/${first}`);
    },
    'an overwrite on a thread, and one for a role that nobody made': async (step, { guild }) => {
        const channel = await step('POST', `/guilds/${guild}/channels`, privateIn(guild));
        const thread = await step('POST', `/channels/${channel}/threads`, { name: 'a', type: 11 });
        const denied = { type: 0, deny: String(SEND_MESSAGES) };
        await step('PUT', `/channels/${thread}/permissions/${guild}`, denied);
        await step('DELETE', `/channels/${thread}/permissions/${guild}`);
        await step('PUT', `/channels/${channel}/permissions/100000000000000001`, denied);
        await step('DELETE', `/channels/${channel}/permissions/100000000000000001`);
    },
    'pinned posts': async (step, { guild }) => {
        const forum = await step('POST', `/guilds/${guild}/channels`, { ...privateIn(guild), type: 15 });
        const post = { name: 'a', message: { content: 'a' } };
        const first = await step('POST', `/channels/${forum}/threads`, post);
        const second = await step('POST', `/channels/${forum}/threads`, post);
        await step('PATCH', `/channels/${first}`, { flags: PINNED });
        await step('PATCH', `/channels/${second}`, { flags: PINNED });
        await step('PATCH', `/channels/${first}`, { flags: 0 });
        await step('PATCH', `/channels/${second}`, { flags: PINNED });
    },
    'the tags of posts': async (step, { guild }) => {
        const forum = await step('POST', `/guilds/${guild}/channels`, {
            ...privateIn(guild),
            type: 15,
            available_tags: [{ name: 'a' }]
        });
        const post = { name: 'a', message: { content: 'a' } };
        await step('POST', `/channels/${forum}/threads`, { ...post, applied_tags: ['100000000000000001'] });
        await step('PATCH', `/channels/${forum}`, { flags: REQUIRE_TAG });
        await step('POST', `/channels/${forum}/threads`, post);
        await step('POST', `/channels/${forum}/threads`, { ...post, applied_tags: ['100000000000000001'] });
        await step('PATCH', `/channels/${forum}`, { flags: 0 });
        await step('POST', `/channels/${forum}/threads`, post);
    },
    'the same nonce twice': async (step, { channel }) => {
        const messages = `/channels/${channel}/messages`;
        // each run needs a new nonce because Discord keeps the old one for a few minutes
        const nonce = `1${String(Date.now())}000000`;
        const first = await step('POST', messages, { content: 'a', nonce, enforce_nonce: true });
        await step('POST', messages, { content: 'b', nonce, enforce_nonce: true });
        await step('POST', messages, { content: 'c', nonce });
        await step('POST', messages, { content: 'd', nonce, enforce_nonce: true });
        await step('DELETE', `${messages}/${first}`);
        await step('POST', messages, { content: 'e', nonce, enforce_nonce: true });
    },
    'deleting system messages': async (step, { guild }) => {
        const channel = await step('POST', `/guilds/${guild}/channels`, privateIn(guild));
        const messages = `/channels/${channel}/messages`;
        const message = await step('POST', messages, { content: 'a' });
        await step('PUT', `${messages}/pins/${message}`);
        await step('DELETE', `${messages}/${await step('GET', `${messages}?limit=1`)}`);
        const thread = await step('POST', `${messages}/${message}/threads`, { name: 'a' });
        const inside = `/channels/${thread}/messages`;
        const start = await step('GET', `${inside}?limit=1`);
        await step('DELETE', `${inside}/${start}`);
        await step('PATCH', `/channels/${thread}`, { name: 'b' });
        const renamed = await step('GET', `${inside}?limit=1`);
        await step('DELETE', `${inside}/${renamed}`);
        await step('POST', `${inside}/bulk-delete`, { messages: [start, renamed] });
        await step('GET', inside);
    },
    'an attachment with a number as its id': async (step, { channel }) => {
        const file = new File(['a'], 'a.txt', { type: 'text/plain' });
        const attachments = [{ id: 0, filename: 'b.txt', description: 'c' }];
        await step('POST', `/channels/${channel}/messages`, { attachments }, file);
    }
};
