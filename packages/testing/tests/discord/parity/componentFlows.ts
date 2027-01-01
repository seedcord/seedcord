import { MessageFlags } from 'discord-api-types/v10';

import type { Flow } from './flows';

const V2 = MessageFlags.IsComponentsV2;
const button = { type: 2, style: 1, custom_id: 'a', label: 'a' };

export const componentFlows: Record<string, Flow> = {
    'messages with components': async (step, { channel }) => {
        const messages = `/channels/${channel}/messages`;
        const id = await step('POST', messages, { content: 'a', components: [{ type: 1, components: [button] }] });
        await step('PATCH', `${messages}/${id}`, { flags: V2, components: [{ type: 10, content: 'a' }] });
        await step('PATCH', `${messages}/${id}`, {
            content: null,
            flags: V2,
            components: [{ type: 10, content: 'a' }]
        });
        await step('PATCH', `${messages}/${id}`, { content: 'back' });
        await step('POST', messages, {
            flags: V2,
            components: [
                {
                    type: 17,
                    components: [{ type: 9, components: [{ type: 10, content: 'a' }], accessory: button }, { type: 14 }]
                }
            ]
        });
    },
    'overflow menus and collapsibles': async (step, { channel }) => {
        const messages = `/channels/${channel}/messages`;
        const text = { type: 10, content: 'a' };
        const menu = {
            type: 25,
            groups: [
                { label: 'a', components: [{ type: 26, custom_id: 'b', label: 'b' }] },
                { components: [{ type: 26, style: 3, label: 'c', url: 'https://seedcord.org' }] }
            ]
        };
        await step('POST', messages, { flags: V2, components: [{ type: 1, components: [button, menu] }] });
        await step('POST', messages, { flags: V2, components: [{ type: 9, accessory: menu, components: [text] }] });
        const items = [
            { label: 'a', components: [text] },
            { label: 'b', description: 'c', expanded: true, components: [{ type: 14 }, text] }
        ];
        await step('POST', messages, { flags: V2, components: [{ type: 24, items }, text] });
    },
    'null in the fields of a message': async (step, { channel }) => {
        const messages = `/channels/${channel}/messages`;
        const send = (...components: object[]): Promise<string> =>
            step('POST', messages, { components: [{ type: 1, components }] });
        const link = { type: 2, style: 5, label: 'a', url: 'https://seedcord.org', custom_id: null };
        await send(link, link);
        await send({ ...button, url: null, sku_id: null, emoji: null });
        const limits = { placeholder: null, min_values: null, max_values: null };
        await send({ type: 5, custom_id: 'a', default_values: null, ...limits });
        await send({ type: 8, custom_id: 'a', channel_types: null });
        const option = { label: 'a', value: 'a', default: true, description: null, emoji: null };
        await send({ type: 3, custom_id: 'a', options: [option], ...limits });
        const embed = { title: 'a', description: null, fields: null, footer: null, image: null, author: null };
        await step('POST', messages, { embeds: [embed] });
        const icon = { icon_url: 'https://seedcord.org/icon.png' };
        for (const author of [{ name: null }, { name: '' }, {}, icon]) {
            await step('POST', messages, { embeds: [{ title: 'a', author }] });
        }
        for (const footer of [{ text: null }, { text: '' }, {}, icon]) {
            await step('POST', messages, { embeds: [{ title: 'a', footer }] });
        }
        for (const embed of [{ author: {} }, { author: icon }, { footer: {} }, { footer: icon }]) {
            await step('POST', messages, { embeds: [embed] });
        }
        await step('POST', messages, { content: 'a', allowed_mentions: { parse: null, users: null, roles: null } });
        await step('POST', messages, { content: 'a', embeds: null, components: null, flags: null, tts: null });
    },
    'an embed picture without a url': async (step, { channel }) => {
        const messages = `/channels/${channel}/messages`;
        for (const picture of [{ url: null }, { url: '' }, {}]) {
            for (const embed of [{ image: picture }, { thumbnail: picture }]) {
                await step('POST', messages, { embeds: [{ title: 'a', ...embed }] });
                await step('POST', messages, { embeds: [embed] });
            }
        }
    },
    'an empty url in an embed or a component': async (step, { channel }) => {
        const messages = `/channels/${channel}/messages`;
        const parts = [{ url: '' }, { author: { name: 'a', url: '' } }, { author: { name: 'a', icon_url: '' } }];
        for (const part of [...parts, { footer: { text: 'a', icon_url: '' } }]) {
            await step('POST', messages, { embeds: [{ title: 'a', ...part }] });
        }
        const gallery = { type: 12, items: [{ media: { url: '' } }] };
        await step('POST', messages, { flags: V2, components: [gallery] });
    },
    'components that Discord fills in': async (step, { channel }) => {
        const options = [{ label: 'a', value: 'a' }];
        const menus = [
            { type: 3, custom_id: 'a', options },
            { type: 5, custom_id: 'b' },
            { type: 8, custom_id: 'c' }
        ];
        await step('POST', `/channels/${channel}/messages`, {
            content: 'a',
            components: menus.map((menu) => ({ type: 1, components: [menu] }))
        });
        await step('POST', `/channels/${channel}/messages`, {
            content: 'a',
            components: [
                {
                    type: 1,
                    components: [
                        { ...button, emoji: { name: '👍' }, disabled: true },
                        { type: 2, style: 5, label: 'a', url: 'https://seedcord.org' }
                    ]
                }
            ]
        });
    }
};
