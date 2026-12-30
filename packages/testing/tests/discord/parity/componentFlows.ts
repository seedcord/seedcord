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
