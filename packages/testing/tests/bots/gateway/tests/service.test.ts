import { createServer } from 'node:http';

import { test } from '@seedcord/testing';
import { expect } from 'vitest';

import type { AddressInfo } from 'node:net';

const SERVICE_MS = 100;
// the real timer, saved before a test fakes the clock
const realSetTimeout = setTimeout;

test('advance() waits for a fetch to another service', async ({ guild, core, discord }) => {
    await using server = createServer((_request, response) => {
        realSetTimeout(() => response.end('news'), SERVICE_MS);
    });
    await new Promise<void>((resolve) => void server.listen(0, '127.0.0.1', resolve));
    // justified: the server listens on a port and not on a pipe
    const { port } = server.address() as AddressInfo;
    setTimeout(() => {
        void fetch(`http://127.0.0.1:${String(port)}`)
            .then((response) => response.text())
            .then((content) => core.rest.post(`/channels/${guild.general.id}/messages`, { body: { content } }));
    }, 1000);

    await discord.advance(1000);

    expect(guild.general.messages.map(({ text }) => text)).toEqual(['news']);
});
