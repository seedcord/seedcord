import { MessageFlags } from 'discord-api-types/v10';

import type { Flow } from './flows';

const PIXEL =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
// 3 by 2 pixels
const WIDE_PNG =
    'iVBORw0KGgoAAAANSUhEUgAAAAMAAAACCAIAAAASFvFNAAAAFUlEQVR4nGM8YSTHwMDAwMDAxAADABSWARxSDvcLAAAAAElFTkSuQmCC';
const ANIMATED =
    'data:image/gif;base64,R0lGODlhAgACAIEAAP8AAAAA/wAAAAAAACH/C05FVFNDQVBFMi4wAwEAAAAh+QQACgAAACwAAAAAAgACAAAIBgABCAQQEAAh+QQBCgABACwAAAAAAgACAIEAAP8AAAAAAAAAAAAIBgABCAQQEAA7';
const V2 = MessageFlags.IsComponentsV2;

export const fileFlows: Record<string, Flow> = {
    'a file that a component or an embed shows': async (step, { channel }) => {
        const messages = `/channels/${channel}/messages`;
        const log = new File(['hello'], 'log.txt', { type: 'text/plain' });
        const withFile = (url: string): object => ({ flags: V2, components: [{ type: 13, file: { url } }] });
        await step('POST', messages, withFile('attachment://log.txt'));
        await step('POST', messages, withFile('attachment://other.txt'), log);
        await step('POST', messages, withFile('attachment://log.txt'), log);
        await step('POST', messages, { flags: V2, components: [{ type: 10, content: 'a' }] }, log);

        const picture = new File(['hello'], 'a.png', { type: 'image/png' });
        const withImage = (url: string): object => ({ embeds: [{ title: 'a', image: { url } }] });
        await step('POST', messages, withImage('attachment://a.png'), picture);
        await step('POST', messages, withImage('attachment://b.png'), picture);
    },
    'a picture': async (step, { channel }) => {
        const picture = new File([Buffer.from(WIDE_PNG, 'base64')], 'a.png', { type: 'image/png' });
        const messages = `/channels/${channel}/messages`;
        await step('POST', messages, { content: 'a' }, picture);
        await step('POST', messages, { embeds: [{ title: 'a', image: { url: 'attachment://a.png' } }] }, picture);
    },
    'an icon in an embed': async (step, { channel }) => {
        const picture = new File([Buffer.from(WIDE_PNG, 'base64')], 'a.png', { type: 'image/png' });
        const messages = `/channels/${channel}/messages`;
        const withFooter = (icon: string): object => ({ embeds: [{ footer: { text: 'a', icon_url: icon } }] });
        await step('POST', messages, withFooter('attachment://a.png'), picture);
        await step('POST', messages, withFooter('attachment://b.png'), picture);
        await step('POST', messages, { embeds: [{ author: { name: 'a', icon_url: 'attachment://a.png' } }] }, picture);
    },
    'an animated emoji': async (step, { guild, channel }) => {
        const emoji = await step('POST', `/guilds/${guild}/emojis`, { name: 'testing_parity', image: ANIMATED });
        const messages = `/channels/${channel}/messages`;
        const message = `${messages}/${await step('POST', messages, { content: 'a' })}`;
        await step('PUT', `${message}/reactions/a:testing_parity:${emoji}/@me`);
        await step('PUT', `${message}/reactions/testing_parity:${emoji}/@me`);
        await step('GET', message);
        await step('GET', `${message}/reactions/testing_parity:${emoji}`);
        await step('DELETE', `${message}/reactions/a:testing_parity:${emoji}/@me`);
        await step('GET', message);
        await step('DELETE', `/guilds/${guild}/emojis/${emoji}`);
    },
    emojis: async (step, { guild }) => {
        const emojis = `/guilds/${guild}/emojis`;
        const emoji = await step('POST', emojis, { name: 'testing_parity', image: PIXEL });
        await step('GET', `${emojis}/${emoji}`);
        await step('PATCH', `${emojis}/${emoji}`, { name: 'testing_parity_2' });
        await step('POST', emojis, { name: 'a', image: PIXEL });
        await step('POST', emojis, { name: 'has spaces', image: PIXEL });
        await step('DELETE', `${emojis}/${emoji}`);
        await step('GET', `${emojis}/${emoji}`);
    }
};
