import { describe, expect, test } from 'vitest';

import { FakeServer } from './fakeDiscord';

import type { APIAttachment, APIMessage } from 'discord-api-types/v10';

const PNG = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    'base64'
);

async function upload(server: FakeServer, file: File): Promise<APIAttachment> {
    const body = new FormData();
    body.set('files[0]', file);
    const url = `https://discord.com/api/v10/channels/${server.general}/messages`;
    const response = await server.discord.fetch(url, { method: 'POST', body });
    // justified: this route answers with the message
    const { attachments } = (await response.json()) as APIMessage;
    const [attachment] = attachments;
    if (!attachment) throw new Error('the message has no attachment');
    return attachment;
}

test('a picture has its size, and any other file does not', async () => {
    const server = new FakeServer();
    const picture = await upload(server, new File([PNG], 'cat.png', { type: 'image/png' }));
    expect(picture).toMatchObject({ width: 1, height: 1 });
    const text = await upload(server, new File(['hello'], 'log.txt', { type: 'text/plain' }));
    expect(text).not.toHaveProperty('width');
});

describe("a file's url", () => {
    const statusOf = async (server: FakeServer, change: (url: URL) => void): Promise<number> => {
        const picture = await upload(server, new File([PNG], 'cat.png'));
        const url = new URL(picture.proxy_url);
        change(url);
        const { status } = await server.discord.fetch(url.href);
        return status;
    };

    test('only works with its signature', async () => {
        const server = new FakeServer();
        await expect(statusOf(server, () => undefined)).resolves.toBe(200);
        await expect(statusOf(server, (url) => void (url.search = ''))).resolves.toBe(404);
        await expect(statusOf(server, (url) => void url.searchParams.set('hm', 'a'))).resolves.toBe(404);
    });

    test("returns the file with Discord's type for it", async () => {
        const server = new FakeServer();
        const typeOf = async (name: string): Promise<string | null> => {
            const { url } = await upload(server, new File(['hi'], name));
            const { headers } = await server.discord.fetch(url);
            return headers.get('content-type');
        };
        await expect(typeOf('notes.txt')).resolves.toBe('text/plain; charset=utf-8');
        await expect(typeOf('notes')).resolves.toBe('application/octet-stream');
    });

    test('still works after the bot adds a width and height to it', async () => {
        const resize = (url: URL): void => {
            url.searchParams.set('width', '300');
            url.searchParams.set('height', '300');
        };
        await expect(statusOf(new FakeServer(), resize)).resolves.toBe(200);
    });
});
