import { SeedcordErrorCode } from '@seedcord/errors';
import { SeedcordTypeError } from '@seedcord/errors/internal';

import { SweepThrottle } from './SweepThrottle';

import type { KvEntry, KvVersioned, KvVersionedDriver } from '@seedcord/types';

// the methods of a D1 binding that this driver calls. tests/kv/drivers.types-test.ts checks that a real D1Database fits
interface D1StatementLike {
    bind(...values: (string | number | null)[]): D1StatementLike;
    first<TRow>(): Promise<TRow | null>;
    run(): Promise<{ meta: { changes: number } }>;
    all<TRow>(): Promise<{ results: TRow[] }>;
}

interface D1DatabaseLike {
    prepare(query: string): D1StatementLike;
}

interface D1DriverOptions {
    /** The table that holds the records. Give each bot its own when several share one database. Defaults to `seedcord_kv`. */
    table?: string | undefined;
}

// D1 refuses a table whose name starts with sqlite_ or _cf_
const TABLE_NAME = /^(?!sqlite_|_cf_)[a-z_]\w*$/i;

type Query =
    | 'createTable'
    | 'createIndex'
    | 'select'
    | 'selectPrefixed'
    | 'upsert'
    | 'insertIfMissing'
    | 'updateIfVersion'
    | 'delete'
    | 'deleteIfVersion'
    | 'deleteExpired';

// checks the name before writing it into the SQL because D1 can't bind a table name as a parameter
function queriesFor(table: string): Record<Query, string> {
    if (!TABLE_NAME.test(table)) throw new SeedcordTypeError(SeedcordErrorCode.CoreKvTableNameInvalid, [table]);
    // quoted so a keyword like order works as a name
    const t = `"${table}"`;
    // ?1 is the current time in every query that checks expiry. #changedRows binds every write query in one order
    const live = '(expires_at IS NULL OR expires_at > ?1)';
    const upsert = `INSERT INTO ${t} (key, value, version, expires_at) VALUES (?2, ?3, ?4, ?5) ON CONFLICT (key) DO UPDATE SET value = excluded.value, version = excluded.version, expires_at = excluded.expires_at`;
    return {
        createTable: `CREATE TABLE IF NOT EXISTS ${t} (key TEXT PRIMARY KEY, value TEXT NOT NULL, version TEXT NOT NULL, expires_at INTEGER)`,
        // the sweep filters on expires_at. D1 bills for every row that a query reads. the dot keeps the
        // index name apart from every valid table name, and SQLite keeps both in one namespace
        createIndex: `CREATE INDEX IF NOT EXISTS "${table}.expires_at" ON ${t} (expires_at)`,
        select: `SELECT value, version FROM ${t} WHERE key = ?2 AND ${live}`,
        // a range on key reads only the matching rows of the primary key index. it misses a key with U+10FFFF
        // right after the prefix because that noncharacter sorts after every other character
        selectPrefixed: `SELECT key, value FROM ${t} WHERE key >= ?2 AND key < ?2 || char(1114111) AND ${live}`,
        upsert,
        // an expired row still holds the key. this write replaces it as if the key were missing
        insertIfMissing: `${upsert} WHERE ${t}.expires_at <= ?1`,
        updateIfVersion: `UPDATE ${t} SET value = ?3, version = ?4, expires_at = ?5 WHERE key = ?2 AND version = ?6 AND ${live}`,
        delete: `DELETE FROM ${t} WHERE key = ?1`,
        deleteIfVersion: `DELETE FROM ${t} WHERE key = ?1 AND version = ?2`,
        deleteExpired: `DELETE FROM ${t} WHERE expires_at <= ?1`
    };
}

/**
 * Stores `config.kv` in a Cloudflare D1 database, in a table that the driver creates on its first
 * call. A collection's `update()` doesn't lose a change when several Workers isolates update one
 * record at once because the driver implements `KvVersionedDriver`.
 *
 * @throws A **SeedcordTypeError** with `CoreKvTableNameInvalid` when `table` isn't a plain SQL name.
 * @example
 * ```ts
 * import { env } from 'cloudflare:workers';
 *
 * new Seedcord({ ...config, kv: new D1Driver(env.DB) });
 * ```
 */
export class D1Driver<TDatabase extends D1DatabaseLike> implements KvVersionedDriver, Disposable {
    #tableReady: Promise<void> | undefined;
    readonly #sweeps = new SweepThrottle();
    readonly #sql: Record<Query, string>;

    constructor(
        /**
         * Register `D1Driver` in `KvTypes` to run your own queries through it.
         *
         * @example
         * ```ts
         * // src/kv.ts
         * import { env } from 'cloudflare:workers';
         *
         * export const driver = new D1Driver(env.DB);
         *
         * declare module '@seedcord/http' {
         *     interface KvTypes {
         *         driver: typeof driver;
         *     }
         * }
         *
         * // in a handler
         * const users = await this.core.kv.driver.database.prepare('SELECT COUNT(*) AS n FROM users').first();
         * ```
         */
        public readonly database: TDatabase,
        { table = 'seedcord_kv' }: D1DriverOptions = {}
    ) {
        this.#sql = queriesFor(table);
    }

    public async get(key: string): Promise<string | undefined> {
        const read = await this.getVersioned(key);
        return read?.value;
    }

    public async set(key: string, value: string, ttlMs?: number): Promise<void> {
        await this.#changedRows(this.#sql.upsert, key, value, ttlMs);
    }

    public async delete(key: string): Promise<void> {
        await this.#ready();
        await this.database.prepare(this.#sql.delete).bind(key).run();
    }

    public async deleteIf(key: string, version: string): Promise<boolean> {
        await this.#ready();
        const { meta } = await this.database.prepare(this.#sql.deleteIfVersion).bind(key, version).run();
        return meta.changes === 1;
    }

    public async *entries(prefix: string): AsyncIterable<KvEntry> {
        await this.#ready();
        const { results } = await this.database
            .prepare(this.#sql.selectPrefixed)
            .bind(Date.now(), prefix)
            .all<{ key: string; value: string }>();
        for (const { key, value } of results) yield [key, value];
    }

    public async getVersioned(key: string): Promise<KvVersioned | undefined> {
        await this.#ready();
        return (await this.database.prepare(this.#sql.select).bind(Date.now(), key).first<KvVersioned>()) ?? undefined;
    }

    public async setIf(key: string, value: string, version: string | undefined, ttlMs?: number): Promise<boolean> {
        const changes =
            version === undefined
                ? await this.#changedRows(this.#sql.insertIfMissing, key, value, ttlMs)
                : await this.#changedRows(this.#sql.updateIfVersion, key, value, ttlMs, version);
        return changes === 1;
    }

    // a D1 binding doesn't hold a connection open
    public [Symbol.dispose](): void {}

    // `extra` binds from ?6 on, like the version that updateIfVersion checks
    async #changedRows(query: string, key: string, value: string, ttlMs?: number, ...extra: string[]): Promise<number> {
        await this.#ready();
        const now = Date.now();
        await this.#maybeSweep(now);
        const expiresAt = ttlMs === undefined ? null : now + ttlMs;
        const { meta } = await this.database
            .prepare(query)
            .bind(now, key, value, crypto.randomUUID(), expiresAt, ...extra)
            .run();
        return meta.changes;
    }

    async #ready(): Promise<void> {
        this.#tableReady ??= this.#createTable().catch((error: unknown) => {
            // the next call tries again. caching the failure would break every call after one D1 error
            this.#tableReady = undefined;
            throw error;
        });
        await this.#tableReady;
    }

    async #createTable(): Promise<void> {
        await this.database.prepare(this.#sql.createTable).run();
        await this.database.prepare(this.#sql.createIndex).run();
    }

    // getVersioned() hides an expired row. only this sweep deletes it from the table
    async #maybeSweep(now: number): Promise<void> {
        if (!this.#sweeps.due(now)) return;
        await this.database
            .prepare(this.#sql.deleteExpired)
            .bind(now)
            .run()
            // a failed sweep would otherwise fail the unrelated write. the next due sweep tries again
            .catch(() => undefined);
    }
}
