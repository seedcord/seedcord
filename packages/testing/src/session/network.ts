import { paint } from '@seedcord/errors';
import { unlessAborted } from '@seedcord/utils/internal';

import { Discord } from '#src/discord/Discord';
import { setupProblem } from '#src/setupProblem';

import type { FetchInit } from '#src/discord/ApiRequest';
import type { TestSession } from './TestSession';

type Network = Pick<TestSession, 'discord' | 'watch'>;

let current: Network | undefined;

// each test has its own Discord. a call to discord.com between two tests throws
export function connectNetwork(session: Network): Disposable {
    current = session;
    return {
        [Symbol.dispose]: () => {
            current = undefined;
        }
    };
}

// call this before anything else loads because @discordjs/rest copies the global fetch
export function takeOverNetwork(): void {
    const realFetch = globalThis.fetch;
    globalThis.fetch = async (input, init) => {
        const url = input instanceof Request ? input.url : String(input);
        if (!Discord.serves(url)) {
            const response = realFetch(input, init);
            return current ? current.watch(response) : response;
        }
        return input instanceof Request ? callDiscordWith(new Request(input, init)) : callDiscord(url, init);
    };
}

export async function callDiscordWith(request: Request): Promise<Response> {
    const { url, method, headers, signal } = request;
    // multipart/form-data, or application/x-www-form-urlencoded for the OAuth2 token routes
    const isForm = headers.get('content-type')?.includes('form') === true;
    // eslint-disable-next-line @typescript-eslint/no-deprecated -- deprecated for servers that read a stranger's upload. the bot itself wrote this one
    const body = isForm ? await request.formData() : await request.text();
    return callDiscord(url, { method, headers, body, signal });
}

interface CallInit extends FetchInit {
    readonly signal?: AbortSignal | null | undefined;
}

// async so that a caller gets a rejection, like from a real fetch
export async function callDiscord(url: string, { signal, ...init }: CallInit = {}): Promise<Response> {
    if (!current) {
        throw setupProblem(
            `Something called ${paint.sky(url)} outside a test. The fake Discord only answers while a test runs. Await that work in the test that starts it.`
        );
    }
    signal?.throwIfAborted();
    return unlessAborted(current.discord.fetch(url, init), signal ?? undefined);
}
