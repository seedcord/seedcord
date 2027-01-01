import { MessageFlags } from 'discord-api-types/v10';

import type { Flow } from './flows';

const PIXEL =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
// 3 by 2 pixels
const WIDE_PNG =
    'iVBORw0KGgoAAAANSUhEUgAAAAMAAAACCAIAAAASFvFNAAAAFUlEQVR4nGM8YSTHwMDAwMDAxAADABSWARxSDvcLAAAAAElFTkSuQmCC';
const ANIMATED =
    'data:image/gif;base64,R0lGODlhAgACAIEAAP8AAAAA/wAAAAAAACH/C05FVFNDQVBFMi4wAwEAAAAh+QQACgAAACwAAAAAAgACAAAIBgABCAQQEAAh+QQBCgABACwAAAAAAgACAIEAAP8AAAAAAAAAAAAIBgABCAQQEAA7';
const STILL_GIF = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
// the comment in this GIF contains bytes that look like a second frame
const STILL_GIF_WITH_COMMENT =
    'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH+BiH5BCH5BAAh+QQBAAAAACwAAAAAAQABAAACAUQAOw==';
// this GIF is animated although its frames don't set a delay
const QUICK_GIF =
    'data:image/gif;base64,R0lGODlhAgACAIEAAP8AAAAA/wAAAAAAACH/C05FVFNDQVBFMi4wAwEAAAAsAAAAAAIAAgAACAYAAQgEEBAALAAAAAACAAIAgQAA/wAAAAAAAAAAAAgGAAEIBBAQADs=';
const ANIMATED_PNG =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAACGFjVEwAAAACAAAAAPONk3AAAAAaZmNUTAAAAAAAAAACAAAAAgAAAAAAAAAAAAEACgAA6FTcAAAAABZJREFUeJxj/M/AwMDAwMTAwMDAwAAADR0BA2rCm+kAAAAaZmNUTAAAAAEAAAACAAAAAgAAAAAAAAAAAAEACgAAcyc21AAAABpmZEFUAAAAAnicY2Rg+M/AwMDEwMDAwMAAAAsfAQM5oA0PAAAAAElFTkSuQmCC';
const ANIMATED_WEBP =
    'data:image/webp;base64,UklGRoQAAABXRUJQVlA4WAoAAAACAAAAAQAAAQAAQU5JTQYAAAAAAAAAAABBTk1GKAAAAAAAAAAAAAEAAAEAAGQAAAJWUDhMDwAAAC8BQAAABxD9j/4HIqL/AQBBTk1GKAAAAAAAAAAAAAEAAAEAAGQAAABWUDhMDwAAAC8BQAAABxDR//4HIqL/AQA=';
const STILL_WEBP = 'data:image/webp;base64,UklGRhwAAABXRUJQVlA4TA8AAAAvAUAAAAcQ/Y/+ByKi/wEA';
const ANIMATED_AVIF =
    'data:image/avif;base64,AAAALGZ0eXBhdmlzAAAAAGF2aWZhdmlzbXNmMWlzbzhtaWYxbWlhZk1BMUIAAADrbWV0YQAAAAAAAAAhaGRscgAAAAAAAAAAcGljdAAAAAAAAAAAAAAAAAAAAAAOcGl0bQAAAAAAAQAAAB5pbG9jAAAAAEQAAAEAAQAAAAEAAAPlAAAAIAAAAChpaW5mAAAAAAABAAAAGmluZmUCAAAAAAEAAGF2MDFDb2xvcgAAAABqaXBycAAAAEtpcGNvAAAAFGlzcGUAAAAAAAAAAgAAAAIAAAAQcGl4aQAAAAADCAgIAAAADGF2MUOBAAwAAAAAE2NvbHJuY2x4AAEADQAGgAAAABdpcG1hAAAAAAAAAAEAAQQBAoMEAAACxm1vb3YAAAB4bXZoZAEAAAAAAAAA51zB6gAAAADnXMHqAAAD6P//////////AAEAAAEAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAAAAAQAAAAAAAAAAAAAAAAAAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAEAAAJGdHJhawAAAGh0a2hkAQAAAQAAAADnXMHqAAAAAOdcweoAAAABAAAAAP//////////AAAAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAAAAAQAAAAAAAAAAAAAAAAAAQAAAAAACAAAAAgAAAAAALGVkdHMAAAAkZWxzdAEAAAEAAAABAAAAAAAAAMgAAAAAAAAAAAABAAAAAAGqbWRpYQAAACxtZGhkAQAAAAAAAADnXMHqAAAAAOdcweoAAAPoAAAAAAAAAMhVxAAAAAAAIWhkbHIAAAAAAAAAAHBpY3QAAAAAAAAAAAAAAAAAAAABVW1pbmYAAAAUdm1oZAAAAAEAAAAAAAAAAAAAACRkaW5mAAAAHGRyZWYAAAAAAAAAAQAAAAx1cmwgAAAAAQAAARVzdGJsAAAAlXN0c2QAAAAAAAAAAQAAAIVhdjAxAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAAAAAIAAgBIAAAASAAAAAAAAAABCkFPTSBDb2RpbmcAAAAAAAAAAAAAAAAAAAAAAAAAAAAAGP//AAAADGF2MUOBAAwAAAAAE2NvbHJuY2x4AAEADQAGgAAAABBjY3N0AAAAAHwAAAAAAAAYc3R0cwAAAAAAAAABAAAAAgAAAGQAAAAcc3RzYwAAAAAAAAABAAAAAQAAAAIAAAABAAAAHHN0c3oAAAAAAAAAAAAAAAIAAAAgAAAAFgAAABRzdGNvAAAAAAAAAAEAAAPlAAAAFHN0c3MAAAAAAAAAAQAAAAEAAAA+bWRhdBIACgwAAAAABm18yAhoNCAyDhAA/IAAAsAAAACspnlAEgAyEjADwIAAAAb8gAACwAAAgACRkA==';
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"><rect width="9" height="9"/></svg>';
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
    'the names of uploaded files': async (step, { channel }) => {
        const names = [
            'my  notes.txt',
            ' lead .txt',
            '..dots..txt',
            '_a-b.c_.txt',
            'a[b]&c@d.txt',
            'a/b\\c.txt',
            'naïve straße.txt',
            '日本 a.txt',
            '日本語.txt',
            'a.日本',
            '.hidden',
            '()'
        ];
        for (const name of names) {
            await step('POST', `/channels/${channel}/messages`, { content: 'a' }, new File(['hi'], name));
        }
    },
    'the types of uploaded files': async (step, { channel }) => {
        const extensions =
            'txt MD csv json xml svg html js ts tsx jsx py java c cpp h go rb php sh toml yml yaml sql lua kt swift cs diff patch srt png jpg webp mp3 wav ogg flac mp4 webm zip gz pdf exe dll zzz';
        const send = (file: File): Promise<string> =>
            step('POST', `/channels/${channel}/messages`, { content: 'a' }, file);
        for (const extension of extensions.split(' ')) await send(new File(['hi'], `a.${extension}`));
        await send(new File(['hi'], 'a.txt', { type: 'image/png' }));
        await send(new File(['hi'], 'a', { type: 'text/plain' }));
        await send(new File([Buffer.from(WIDE_PNG, 'base64')], 'a.txt'));
    },
    'a link to a file that Discord renames': async (step, { channel }) => {
        const file = new File(['hi'], 'my notes.txt');
        const send = (url: string, filename?: string, sent = file): Promise<string> => {
            const attachments = filename === undefined ? undefined : [{ id: 0, filename }];
            const components = [{ type: 13, file: { url: `attachment://${url}` } }];
            return step('POST', `/channels/${channel}/messages`, { flags: V2, components, attachments }, sent);
        };
        for (const url of ['my notes.txt', 'my_notes.txt', 'my%20notes.txt']) await send(url);
        await send('the log.txt', 'the log.txt');
        await send('my notes.txt', 'the log.txt');
        await send('b.png', 'b.png');
        await send('naïve.txt', undefined, new File(['hi'], 'naïve.txt'));
        await send('日本語.txt', undefined, new File(['hi'], '日本語.txt'));
        const picture = new File([Buffer.from(WIDE_PNG, 'base64')], 'my pic.png');
        for (const embed of [
            { image: { url: 'attachment://my pic.png' } },
            { image: { url: 'attachment://my_pic.png' } }
        ]) {
            await step('POST', `/channels/${channel}/messages`, { embeds: [{ title: 'a', ...embed }] }, picture);
        }
        const footer = { text: 'a', icon_url: 'attachment://my pic.png' };
        await step('POST', `/channels/${channel}/messages`, { embeds: [{ footer }] }, picture);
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
    'images that Discord can refuse': async (step, { application, guild, channel }) => {
        const places = [`/guilds/${guild}/emojis`, `/applications/${application}/emojis`];
        const png = PIXEL.slice(PIXEL.indexOf(',') + 1);
        const dataUri = (type: string, bytes: Uint8Array | string): string =>
            `data:${type};base64,${Buffer.from(bytes).toString('base64')}`;
        const padded = (start: Uint8Array, bytes: number): Uint8Array => Buffer.concat([start, Buffer.alloc(bytes)]);
        const notImages = {
            letter: 'a',
            empty: '',
            textFile: dataUri('text/plain', 'hello'),
            textNamedPng: dataUri('image/png', 'hello'),
            svg: dataUri('image/svg+xml', SVG)
        };
        const images = [
            ...Object.values(notImages),
            png,
            dataUri('image/gif', Buffer.from(png, 'base64')),
            dataUri('image/jpg', Buffer.from(ANIMATED.slice(ANIMATED.indexOf(',') + 1), 'base64')),
            STILL_GIF,
            dataUri('image/png', padded(Buffer.from(png, 'base64'), 256 * 1024)),
            dataUri('image/png', padded(Buffer.from(png, 'base64'), 2 * 1024 * 1024)),
            dataUri('image/png', padded(Buffer.from('hello'), 2 * 1024 * 1024))
        ];
        for (const image of images) {
            for (const emojis of places) {
                const emoji = await step('POST', emojis, { name: 'testing_parity', image });
                if (emoji !== '') await step('DELETE', `${emojis}/${emoji}`);
            }
        }
        const named = { name: 'testing-parity' };
        const webhook = `/webhooks/${await step('POST', `/channels/${channel}/webhooks`, { ...named, avatar: 'a' })}`;
        for (const avatar of Object.values(notImages)) {
            await step('PATCH', webhook, { avatar: PIXEL });
            await step('PATCH', webhook, { avatar });
        }
        await step('DELETE', webhook);
    },
    'which emojis are animated': async (step, { guild }) => {
        const emojis = `/guilds/${guild}/emojis`;
        const gifs = [STILL_GIF_WITH_COMMENT, QUICK_GIF];
        for (const image of [...gifs, ANIMATED_WEBP, STILL_WEBP, ANIMATED_AVIF, ANIMATED_PNG]) {
            const emoji = await step('POST', emojis, { name: 'testing_parity', image });
            if (emoji !== '') await step('DELETE', `${emojis}/${emoji}`);
        }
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
