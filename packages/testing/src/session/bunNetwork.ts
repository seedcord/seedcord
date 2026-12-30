import https from 'node:https';
import { createRequire } from 'node:module';

import { paint } from '@seedcord/errors';

import { Discord } from '#src/discord/Discord';
import { setupProblem } from '#src/setupProblem';

import type { RequestOptions } from 'node:https';

// only undici accepts an origin
type Target = string | URL | (RequestOptions & { readonly origin?: string });

// @mswjs/interceptors doesn't work on Bun. discord.js uses the global fetch there, and undici's for file urls
export function takeOverBunNetwork(): void {
    // undici is built into Bun
    // justified: it exports these two
    const undici = createRequire(import.meta.url)('undici') as { fetch: unknown; request: (target: Target) => unknown };
    undici.fetch = globalThis.fetch;
    undici.request = refusing('undici', undici.request);
    https.get = refusing('node:https', https.get);
    https.request = refusing('node:https', https.request);
}

function refusing<Call extends (target: Target, ...rest: never[]) => unknown>(client: string, call: Call): Call {
    // justified: it passes the same arguments on, and returns what the client returns
    return ((target: Target, ...rest: never[]) => {
        const url = urlOf(target);
        if (Discord.serves(url)) {
            throw setupProblem(
                `Something called ${paint.sky(url)} through ${paint.bold(client)}. On Bun, the fake Discord can only answer ${paint.bold('fetch()')}. Run this test on Node.`
            );
        }
        return call(target, ...rest);
    }) as Call;
}

function urlOf(target: Target): string {
    if (typeof target === 'string') return target;
    if (target instanceof URL) return target.href;
    const origin = target.origin ?? `https://${target.hostname ?? target.host ?? 'localhost'}`;
    return `${origin}${target.path ?? '/'}`;
}
