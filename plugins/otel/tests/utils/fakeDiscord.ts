import { createServer } from 'node:http';

import { HttpStatus } from '@seedcord/utils/internal/http';

import { listen } from '#tests/utils/listen';

export interface FakeDiscord extends AsyncDisposable {
    /** The api base for `@discordjs/rest`'s `api` option. */
    readonly url: string;
}

// Discord's 429 headers. this limit resets in 50ms
const RATE_LIMITED = {
    'retry-after': '0.05',
    'x-ratelimit-bucket': 'limited',
    'x-ratelimit-limit': '1',
    'x-ratelimit-remaining': '0',
    'x-ratelimit-reset-after': '0.05'
};

// the first request to a path containing `rate-limited` gets a 429. @discordjs/rest then waits and retries.
// a path containing `missing` gets a 404, which @discordjs/rest rejects with a DiscordAPIError
export async function startFakeDiscord(): Promise<FakeDiscord> {
    let limitedOnce = false;
    const server = createServer((request, response) => {
        if (request.url?.includes('missing') === true) {
            response.writeHead(HttpStatus.NotFound, { 'content-type': 'application/json' });
            response.end('{"message":"Unknown Channel","code":10003}');
            return;
        }
        if (!limitedOnce && request.url?.includes('rate-limited') === true) {
            limitedOnce = true;
            response.writeHead(HttpStatus.TooManyRequests, { 'content-type': 'application/json', ...RATE_LIMITED });
        } else {
            response.writeHead(HttpStatus.Ok, { 'content-type': 'application/json' });
        }
        response.end('{}');
    });
    const origin = await listen(server);
    return { url: `${origin}/api`, [Symbol.asyncDispose]: () => server[Symbol.asyncDispose]() };
}
