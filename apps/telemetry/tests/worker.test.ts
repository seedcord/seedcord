import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { HttpStatus } from '@seedcord/utils/internal/http';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import handler from '#src/worker';

import type { UsageEvent } from '@seedcord/cli-prompts/usage';

// 0.8.0 exists for create-seedcord and not for seedcord, the two packages version on their own
const PUBLISHED = new Set(['seedcord@1.0.0-rc.1', 'create-seedcord@0.8.0']);

const EVENT: UsageEvent = {
    command: 'build',
    version: '1.0.0-rc.1',
    node: '24.22.1',
    bun: null,
    os: 'linux',
    packageManager: 'pnpm',
    ranBy: 'person',
    durationMs: 1200,
    errorCodes: [],
    transport: 'gateway',
    runtime: 'server',
    plugins: ['kysely', 'tasks'],
    machineId: '0b6c3b2e-8f0e-4a5f-9d7a-3c1e2f4a5b6c'
};

const MIGRATION = readFileSync(join(import.meta.dirname, '../migrations/0001_runs.sql'), 'utf8');

type Row = Record<string, unknown>;
type TelemetryEnv = Parameters<typeof handler.fetch>[1];

interface FakeEnv extends TelemetryEnv {
    rows: () => Row[];
    columns: () => string[];
}

// the real migration and the Worker's real INSERT run against node:sqlite because D1 is SQLite
function fakeEnv(allowed = true): FakeEnv {
    const db = new DatabaseSync(':memory:');
    db.exec(MIGRATION);
    const statement = (sql: string): unknown => ({
        bind: (...values: (string | number | null)[]) => ({
            run: () => Promise.resolve(db.prepare(sql).run(...values))
        })
    });
    return {
        // the cast holds while the Worker only calls prepare().bind().run(). Another D1 method in worker.ts needs a stub here
        USAGE: { prepare: statement } as TelemetryEnv['USAGE'],
        USAGE_LIMIT: { limit: () => Promise.resolve({ success: allowed }) },
        rows: () => db.prepare('SELECT * FROM runs').all(),
        columns: () =>
            db
                .prepare('SELECT name FROM pragma_table_info(?)')
                .all('runs')
                .map((row) => String(row.name))
    };
}

// workerd sets content-length on every incoming request with a fixed body. A Request built here needs it set by hand
function post(text: string, headers: Record<string, string> = {}): Request {
    return new Request('https://seedcord.org/telemetry', {
        method: 'POST',
        headers: {
            'content-type': 'application/json',
            'cf-connecting-ip': '203.0.113.7',
            'content-length': String(new TextEncoder().encode(text).byteLength),
            ...headers
        },
        body: text
    });
}

function postEvent(body: unknown): Request {
    return post(JSON.stringify(body));
}

// the npm registry answers 200 for a published version and 404 for anything else
beforeEach(() => {
    vi.stubGlobal('fetch', (url: string) => {
        const [, name, version] = /registry\.npmjs\.org\/([^/]+)\/(.+)$/.exec(url) ?? [];
        return Promise.resolve(
            new Response(null, { status: PUBLISHED.has(`${name}@${version}`) ? HttpStatus.Ok : HttpStatus.NotFound })
        );
    });
});

afterEach(() => {
    vi.unstubAllGlobals();
});

describe('the telemetry worker', () => {
    it('stores one row per run', async () => {
        const env = fakeEnv();

        const response = await handler.fetch(postEvent({ ...EVENT, errorCodes: [3307, 1011] }), env);

        expect(response.status).toBe(HttpStatus.NoContent);
        expect(env.rows()).toEqual([
            {
                at: expect.any(String) as unknown,
                command: 'build',
                version: '1.0.0-rc.1',
                node: '24.22.1',
                bun: null,
                os: 'linux',
                package_manager: 'pnpm',
                ran_by: 'person',
                duration_ms: 1200,
                error_codes: '[3307,1011]',
                transport: 'gateway',
                runtime: 'server',
                plugins: '["kysely","tasks"]',
                machine_id: EVENT.machineId
            }
        ]);
    });

    it('checks a create event against the create-seedcord versions', async () => {
        const env = fakeEnv();

        const create = await handler.fetch(postEvent({ ...EVENT, command: 'create', version: '0.8.0' }), env);
        const build = await handler.fetch(postEvent({ ...EVENT, command: 'build', version: '0.8.0' }), env);

        expect([create.status, build.status]).toEqual([HttpStatus.NoContent, HttpStatus.BadRequest]);
    });

    it('has every column of the table listed in the README', () => {
        const readme = readFileSync(join(import.meta.dirname, '../README.md'), 'utf8');
        const listed = [...readme.matchAll(/^\| `(\w+)` \|/gm)].map(([, name]) => name);

        expect(listed).toEqual(fakeEnv().columns());
    });

    it.each([
        ['an unknown field', { ...EVENT, path: '/home/someone' }],
        ['a value outside its list', { ...EVENT, os: 'plan9' }],
        ['a string past its cap', { ...EVENT, version: `1.0.0-${'x'.repeat(100)}` }],
        ['a version nobody published', { ...EVENT, version: '9.9.9' }]
    ])("refuses %s and doesn't write a row", async (_, body) => {
        const env = fakeEnv();

        const response = await handler.fetch(postEvent(body), env);

        expect(response.status).toBe(HttpStatus.BadRequest);
        expect(env.rows()).toEqual([]);
    });

    it('refuses a body past its size cap before it parses it', async () => {
        const response = await handler.fetch(post('x'.repeat(64 * 1024)), fakeEnv());

        expect(response.status).toBe(HttpStatus.ContentTooLarge);
    });

    it('refuses a body that is not json', async () => {
        const response = await handler.fetch(post('{'), fakeEnv());

        expect(response.status).toBe(HttpStatus.BadRequest);
    });

    it('asks the registry again after a lookup fails', async () => {
        // the worker caches lookups for the whole file. No other test looks up this version
        const event = { ...EVENT, version: '1.0.0-rc.2' };
        const registry = vi.fn<(url: string) => Promise<Response>>(() => Promise.resolve(new Response(null)));
        registry.mockRejectedValueOnce(new TypeError('fetch failed'));
        vi.stubGlobal('fetch', registry);

        const failed = await handler.fetch(postEvent(event), fakeEnv());
        const retried = await handler.fetch(postEvent(event), fakeEnv());

        expect([failed.status, retried.status]).toEqual([HttpStatus.BadRequest, HttpStatus.NoContent]);
    });

    it('refuses an address past its rate limit', async () => {
        const env = fakeEnv(false);

        const response = await handler.fetch(postEvent(EVENT), env);

        expect(response.status).toBe(HttpStatus.TooManyRequests);
        expect(env.rows()).toEqual([]);
    });

    it('answers only POST', async () => {
        const response = await handler.fetch(new Request('https://seedcord.org/telemetry'), fakeEnv());

        expect(response.status).toBe(HttpStatus.MethodNotAllowed);
    });
});
