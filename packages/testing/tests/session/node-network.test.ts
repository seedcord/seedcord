import dns from 'node:dns';
import { once } from 'node:events';
import { createServer } from 'node:http';
import https from 'node:https';
import { createRequire } from 'node:module';
import { text } from 'node:stream/consumers';

import { RESTJSONErrorCodes } from 'discord-api-types/v10';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { connectNetwork } from '#src/session/network';
import { takeOverNodeNetwork } from '#src/session/nodeNetwork';
import { newDiscord } from '#tests/discord/fakeDiscord';

import type { IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';

interface Answer {
    readonly status: number | undefined;
    readonly body: string;
}
type Get = (url: string) => Promise<Answer>;

const getWith =
    (download: (url: string) => Promise<Response>): Get =>
    async (url) => {
        const response = await download(url);
        return { status: response.status, body: await response.text() };
    };

const requireFromDiscordJs = createRequire(createRequire(import.meta.url).resolve('discord.js'));
// justified: every version of undici exports fetch
const undici = requireFromDiscordJs('undici') as { readonly fetch: typeof fetch };

const CLIENTS: [name: string, get: Get][] = [
    ["node's fetch", getWith(fetch)],
    ["discord.js's undici", getWith(undici.fetch)],
    [
        'node:https',
        async (url) => {
            const { promise, resolve, reject } = Promise.withResolvers<IncomingMessage>();
            https.get(url, resolve).on('error', reject);
            const response = await promise;
            return { status: response.statusCode, body: await text(response) };
        }
    ]
];

beforeAll(() => {
    // a request that the kit misses fails here and doesn't reach the real Discord
    const lookup = vi.spyOn(dns, 'lookup').mockImplementation(() => {
        throw new Error('the kit missed this request');
    });
    takeOverNodeNetwork();
    // otherwise the next test file in this worker won't be able to look up a host
    return () => void lookup.mockRestore();
});

// bun-network.test.ts covers Bun
describe.skipIf(process.versions.bun !== undefined).for(CLIENTS)('a request from %s', ([, get]) => {
    it.for([
        'https://discord.com',
        'https://canary.discord.com',
        'https://discordapp.com',
        'https://ptb.discordapp.com'
    ])("gets the fake's answer for %s", async (origin) => {
        using _network = connectNetwork({ discord: newDiscord(), watch: (work) => work });
        const { body } = await get(`${origin}/api/v10/guilds/1`);
        expect(JSON.parse(body)).toMatchObject({ code: RESTJSONErrorCodes.UnknownGuild });
    });

    it("gets the fake's files", async () => {
        using _network = connectNetwork({ discord: newDiscord(), watch: (work) => work });
        const avatar = await get('https://cdn.discordapp.com/avatars/1/a.png');
        expect(avatar.body).toContain('PNG');
        const missing = await get('https://cdn.discordapp.com/attachments/1/2/a.png?ex=1');
        expect(missing.status).toBe(404);
    });
});

it("doesn't answer requests to other hosts", async () => {
    vi.mocked(dns.lookup).mockRestore();
    await using server = createServer((_request, response) => response.end('from the server'));
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    // justified: a server on a port has this kind of address
    const { port } = server.address() as AddressInfo;

    const response = await fetch(`http://127.0.0.1:${String(port)}`, { headers: { connection: 'close' } });
    expect(await response.text()).toBe('from the server');
});
