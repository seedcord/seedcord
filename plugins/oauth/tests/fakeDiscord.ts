import { once } from 'node:events';
import { createServer } from 'node:http';

import { HttpStatus } from '@seedcord/utils/internal/http';
import { onTestFinished } from 'vite-plus/test';

import type { IncomingHttpHeaders } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Promisable } from 'type-fest';

// how long discord's access tokens last
export const WEEK_SECONDS = 7 * 24 * 60 * 60;
// the client refreshes a token that has under 5 minutes left
export const ABOUT_TO_EXPIRE_SECONDS = 60;

export interface SeenRequest {
    method: string;
    // without the api prefix or the query
    route: string;
    // the query with its `?`, or an empty string
    search: string;
    headers: IncomingHttpHeaders;
    body: string;
}

interface Reply {
    status?: number;
    json?: unknown;
}

interface FakeDiscord {
    // pass as a REST client's `api` option
    api: string;
    requests: SeenRequest[];
}

// listen() without a host also takes connections from other machines on the network
const LOOPBACK = '127.0.0.1';

export async function fakeDiscord(reply: (request: SeenRequest) => Promisable<Reply>): Promise<FakeDiscord> {
    const requests: SeenRequest[] = [];
    const server = createServer((request, response) => {
        const chunks: Buffer[] = [];
        request.on('data', (chunk: Buffer) => chunks.push(chunk));
        request.on('end', () => {
            const url = new URL(request.url ?? '', 'http://localhost');
            const seen: SeenRequest = {
                method: request.method ?? '',
                route: url.pathname.replace(/^\/api\/v\d+/u, ''),
                search: url.search,
                headers: request.headers,
                body: Buffer.concat(chunks).toString()
            };
            requests.push(seen);
            void Promise.resolve(reply(seen)).then(({ status = HttpStatus.Ok, json = {} }) => {
                if (status === HttpStatus.NoContent) {
                    response.writeHead(status).end();
                    return;
                }
                response.writeHead(status, { 'content-type': 'application/json' });
                response.end(JSON.stringify(json));
            });
        });
    }).listen(0, LOOPBACK);
    await once(server, 'listening');
    onTestFinished(() => void server.close());
    // justified: address() is AddressInfo once a TCP server is listening
    const { port } = server.address() as AddressInfo;
    return { api: `http://${LOOPBACK}:${port}/api`, requests };
}
