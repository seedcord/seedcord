import { usageEvent } from '@seedcord/cli-prompts/usage';

import type { D1Database, RateLimit } from '@cloudflare/workers-types';
import type { UsageEvent } from '@seedcord/cli-prompts/usage';

export interface TelemetryEnv {
    USAGE: Pick<D1Database, 'prepare'>;
    USAGE_LIMIT: Pick<RateLimit, 'limit'>;
}

const NO_CONTENT = 204;
const BAD_REQUEST = 400;
const METHOD_NOT_ALLOWED = 405;
const CONTENT_TOO_LARGE = 413;
const TOO_MANY_REQUESTS = 429;

// a real event comes in under 1 KiB
const MAX_BODY_BYTES = 2 * 1024;

const INSERT_RUN = `INSERT INTO runs (command, version, node, bun, os, package_manager, ran_by, duration_ms, error_codes, transport, runtime, plugins, machine_id)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;

// npm confirmed every version in here. Anyone can post a made-up version. Caching those too would grow the set without limit
const published = new Set<string>();

async function isPublished(event: UsageEvent): Promise<boolean> {
    const name = event.command === 'create' ? 'create-seedcord' : 'seedcord';
    const key = `${name}/${event.version}`;
    if (published.has(key)) return true;
    const found = await fetch(`https://registry.npmjs.org/${key}`).then(
        (response) => response.ok,
        () => false
    );
    if (found) published.add(key);
    return found;
}

async function parsedEvent(request: Request): Promise<UsageEvent | undefined> {
    const body: unknown = await request.json().catch(() => undefined);
    const parsed = usageEvent.safeParse(body);
    if (!parsed.success) return undefined;
    return (await isPublished(parsed.data)) ? parsed.data : undefined;
}

function insertRun(env: TelemetryEnv, event: UsageEvent): Promise<unknown> {
    return env.USAGE.prepare(INSERT_RUN)
        .bind(
            event.command,
            event.version,
            event.node,
            event.bun,
            event.os,
            event.packageManager,
            event.ranBy,
            event.durationMs,
            JSON.stringify(event.errorCodes),
            event.transport,
            event.runtime,
            JSON.stringify(event.plugins),
            event.machineId
        )
        .run();
}

const handler = {
    async fetch(request: Request, env: TelemetryEnv): Promise<Response> {
        if (request.method !== 'POST') return new Response(null, { status: METHOD_NOT_ALLOWED });

        const { success } = await env.USAGE_LIMIT.limit({ key: request.headers.get('cf-connecting-ip') ?? 'unknown' });
        if (!success) return new Response(null, { status: TOO_MANY_REQUESTS });

        // cloudflare buffers every body and sets content-length before the Worker runs
        if (Number(request.headers.get('content-length')) > MAX_BODY_BYTES) {
            return new Response(null, { status: CONTENT_TOO_LARGE });
        }

        const event = await parsedEvent(request);
        if (event === undefined) return new Response(null, { status: BAD_REQUEST });

        await insertRun(env, event);
        return new Response(null, { status: NO_CONTENT });
    }
};

export default handler;
