import { usageEvent } from '@seedcord/cli-prompts/usage';
import { HttpStatus } from '@seedcord/utils/internal/http';

import type { D1Database, RateLimit } from '@cloudflare/workers-types';
import type { UsageEvent } from '@seedcord/cli-prompts/usage';

interface TelemetryEnv {
    USAGE: Pick<D1Database, 'prepare'>;
    USAGE_LIMIT: Pick<RateLimit, 'limit'>;
}

// a real event comes in under 1 KiB
const MAX_BODY_BYTES = 2 * 1024;

const INSERT_RUN = `INSERT INTO runs (command, version, node, bun, os, package_manager, ran_by, duration_ms, error_codes, transport, runtime, plugins, machine_id)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;

// the set holds versions that npm confirmed. Caching made-up versions too would grow it without limit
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
        if (request.method !== 'POST') return new Response(null, { status: HttpStatus.MethodNotAllowed });

        const { success } = await env.USAGE_LIMIT.limit({ key: request.headers.get('cf-connecting-ip') ?? 'unknown' });
        if (!success) return new Response(null, { status: HttpStatus.TooManyRequests });

        // cloudflare buffers every body and sets content-length before the Worker runs
        if (Number(request.headers.get('content-length')) > MAX_BODY_BYTES) {
            return new Response(null, { status: HttpStatus.ContentTooLarge });
        }

        const event = await parsedEvent(request);
        if (event === undefined) return new Response(null, { status: HttpStatus.BadRequest });

        await insertRun(env, event);
        return new Response(null, { status: HttpStatus.NoContent });
    }
};

export default handler;
