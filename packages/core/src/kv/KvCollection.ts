import { SeedcordErrorCode } from '@seedcord/errors';
import { SeedcordError, SeedcordRangeError, SeedcordTypeError } from '@seedcord/errors/internal';
import { asError, isPlainObject } from '@seedcord/utils/internal';
import { random } from 'es-toolkit/math/random';
import { delay } from 'es-toolkit/promise/delay';

import type { KvEvent } from './KvEvent';
import type { KvVersionedDriver } from '@seedcord/types';
import type { KeyedQueue } from '@seedcord/utils/internal';
import type { Except, ExcludeStrict, Jsonify, Simplify } from 'type-fest';

// 16 writers on one key averaged under 2 retries per update when we measured. 50 leaves room for a busier key
const UPDATE_ATTEMPTS = 50;
// a random wait keeps two processes from colliding again on the next try. 49 waits of at most 10ms add up
// to under half a second. discord waits 3 seconds for the reply to an interaction
const RETRY_WAIT_MAX_MS = 10;

/**
 * `TRecord` as a {@link KvCollection} reads it back after `JSON.stringify` and `JSON.parse`. A `Date`
 * reads back as its ISO string.
 */
// a hover shows the record's fields in place of JsonifyObject<...>. SimplifyDeep hits TS2589 in get()
export type Stored<TRecord> = Simplify<Jsonify<TRecord>>;

export type AroundKv = <TResult>(
    operation: KvEvent['operation'],
    key: string,
    queued: () => Promise<TResult>
) => Promise<TResult>;

// another app's JSON under the same key better not have this field
const RECORD_MARK = '__seedcord';

// expiresAt covers backends that ignore a ttl, like unstorage's fs driver
interface RecordJson<TValue> {
    [RECORD_MARK]: 1;
    value: TValue;
    expiresAt?: number;
}

// the record types reject a function or a bigint, but a recursive type like `{ self?: Loop }` still compiles
function serialized(key: string, record: RecordJson<unknown>): string {
    try {
        return JSON.stringify(record);
    } catch (error) {
        throw new SeedcordTypeError(SeedcordErrorCode.CoreKvUnserializable, [key, asError(error).message], {
            cause: error
        });
    }
}

// value is optional because JSON.stringify writes `{}` for a record stored as undefined
type ParsedRecordJson = Partial<Except<RecordJson<unknown>, 'expiresAt'>> & {
    // versions before the ttl check stored null for a ttl of Infinity
    expiresAt?: RecordJson<unknown>['expiresAt'] | null;
};

function isUnmarkedRecord(stored: Record<string, unknown>): boolean {
    return Object.keys(stored).every((field) => field === 'value' || field === 'expiresAt');
}

function isRecordJson(stored: unknown): stored is ParsedRecordJson {
    return (
        isPlainObject(stored) &&
        // we let other fields pass because a newer version can add them. else adding extra
        // fields would become breaking for older versions
        (RECORD_MARK in stored || isUnmarkedRecord(stored)) &&
        (stored.expiresAt === undefined || stored.expiresAt === null || typeof stored.expiresAt === 'number')
    );
}

function parsed(key: string, raw: string): ParsedRecordJson {
    let stored: unknown;
    try {
        stored = JSON.parse(raw);
    } catch (error) {
        throw new SeedcordError(SeedcordErrorCode.CoreKvUnparsable, [key, asError(error).message], { cause: error });
    }
    if (!isRecordJson(stored)) throw new SeedcordError(SeedcordErrorCode.CoreKvNotARecord, [key]);
    return stored;
}

/**
 * The records of one type, stored under one name in `config.kv`. Get one from
 * `kv.collection<T>('name')`.
 *
 * The collection stores every record as JSON. A `Date` you store reads back from `get()`
 * as an ISO string.
 *
 * @example
 * ```ts
 * interface Profile { bio: string; joinedAt: Date }
 * const profiles = this.core.kv.collection<Profile>('profile');
 *
 * await profiles.set(user.id, { bio: 'hi', joinedAt: new Date() });
 * const profile = await profiles.get(user.id); // { bio: string; joinedAt: string } | undefined
 * await profiles.delete(user.id);
 * ```
 */
export class KvCollection<TRecord> {
    readonly #driver: KvVersionedDriver;
    readonly #prefix: string;
    readonly #updates: KeyedQueue;
    // wraps each call from outside #updates. otherwise a hook holds the key's slot and its own calls to that key wait forever
    readonly #around: AroundKv;

    constructor(driver: KvVersionedDriver, prefix: string, updates: KeyedQueue, around: AroundKv) {
        this.#driver = driver;
        this.#prefix = prefix;
        this.#updates = updates;
        this.#around = around;
    }

    /**
     * Reads the record stored under `id`. Resolves to `undefined` when nothing is there or the record expired.
     *
     * @throws A **SeedcordError** with `CoreKvUnparsable` when the stored text isn't valid JSON, like a file that another process was still writing.
     * @throws A **SeedcordError** with `CoreKvNotARecord` when the stored JSON isn't a record that a kv collection wrote.
     */
    public async get(id: string): Promise<Stored<TRecord> | undefined> {
        const key = this.#prefix + id;
        const raw = await this.#read(key);
        const live = this.#live(key, raw);
        if (raw !== undefined && live === undefined) await this.#deleteExpired(key);
        return live?.value;
    }

    /**
     * Stores `value` under `id` and replaces whatever was there.
     *
     * @param ttlMs - How long the record lasts, in milliseconds. Leave it out to keep the record until you delete it.
     * @throws A **SeedcordRangeError** with `CoreKvTtlInvalid` when the ttl isn't a finite number.
     */
    public async set(id: string, value: TRecord, ttlMs?: number): Promise<void> {
        const key = this.#prefix + id;
        await this.#write('write', key, async () => this.#driver.set(key, this.#serialized(key, value, ttlMs), ttlMs));
    }

    /** Removes the record under `id`. */
    public async delete(id: string): Promise<void> {
        const key = this.#prefix + id;
        await this.#write('delete', key, async () => this.#driver.delete(key));
    }

    /**
     * Stores what `next` returns for the record under `id`, then resolves to that value. `next` gets
     * the current record, or `undefined` when there is none.
     *
     * Use it over a `get()` then a `set()` when two calls can change one record at the same time.
     * In this process, none of them loses another's change because `set()`, `delete()`, and `update()`
     * calls on one id run one after the other.
     *
     * Two processes sharing one backend can both read before either writes. If the driver in
     * `config.kv` implements `KvVersionedDriver`, like `D1Driver`, `update()` reads again and calls
     * `next` again when another process wrote the record first. With any other driver, the second
     * write replaces the first one's change.
     *
     * @param next - Keep it free of side effects because it can run more than once.
     * @param ttlMs - How many milliseconds the stored record lasts. Pass a function to work it out from the record. Leave it out to keep the record until you delete it.
     * @throws A **SeedcordError** with `CoreKvUnparsable` when the stored text isn't valid JSON, like a file that another process was still writing.
     * @throws A **SeedcordError** with `CoreKvNotARecord` when the stored JSON isn't a record that a kv collection wrote.
     * @throws A **SeedcordRangeError** with `CoreKvTtlInvalid` when the ttl isn't a finite number.
     * @throws A **SeedcordError** with `CoreKvUpdateContended` when other processes wrote the record first on every retry.
     * @example
     * ```ts
     * // counts a run of the command and resolves to the new count
     * const runs = await counts.update(user.id, (count) => (count ?? 0) + 1);
     * ```
     */
    public async update(
        id: string,
        next: (current: Stored<TRecord> | undefined) => TRecord,
        ttlMs?: number | ((value: TRecord) => number)
    ): Promise<TRecord> {
        const key = this.#prefix + id;
        const ttlOf = (value: TRecord): number | undefined => (typeof ttlMs === 'function' ? ttlMs(value) : ttlMs);
        return this.#write('write', key, async () => {
            for (let attempt = 0; attempt < UPDATE_ATTEMPTS; attempt++) {
                if (attempt > 0) await delay(random(1, Math.min(RETRY_WAIT_MAX_MS, 2 ** attempt)));
                const read = await this.#driver.getVersioned(key);
                const value = next(this.#live(key, read?.value)?.value);
                const ttl = ttlOf(value);
                if (await this.#driver.setIf(key, this.#serialized(key, value, ttl), read?.version, ttl)) return value;
            }
            throw new SeedcordError(SeedcordErrorCode.CoreKvUpdateContended, [key, UPDATE_ATTEMPTS]);
        });
    }

    /**
     * Yields `[id, record]` for every record in this collection that hasn't expired. Use it to read
     * back what the bot saved before a restart.
     *
     * @throws A **SeedcordError** when the backend can't list its keys, like `@keyv/memcache`.
     * @throws A **SeedcordError** with `CoreKvUnparsable` when the stored text isn't valid JSON, like a file that another process was still writing.
     * @throws A **SeedcordError** with `CoreKvNotARecord` when the stored JSON isn't a record that a kv collection wrote.
     * @example
     * ```ts
     * // schedules every saved reminder again after a restart
     * for await (const [id, reminder] of reminders.entries()) schedule(id, reminder);
     * ```
     */
    public async *entries(): AsyncIterable<[id: string, record: Stored<TRecord>]> {
        const expired: string[] = [];
        const writes = this.#updates.watchWrites();
        try {
            for await (const [key, listed] of this.#driver.entries(this.#prefix)) {
                // a set that overlaps the driver's read can leave a half-written record in the listing
                const raw = writes.overlaps(key) ? await this.#read(key) : listed;
                const live = this.#live(key, raw);
                if (live === undefined) expired.push(key);
                else yield [key.slice(this.#prefix.length), live.value];
            }
        } finally {
            writes.stop();
            // deletes wait until the listing ends. a driver may be reading from an open cursor
            await Promise.all(expired.map(async (key) => this.#deleteExpired(key)));
        }
    }

    #serialized(key: string, value: TRecord, ttlMs: number | undefined): string {
        if (ttlMs !== undefined && !Number.isFinite(ttlMs)) {
            throw new SeedcordRangeError(SeedcordErrorCode.CoreKvTtlInvalid, [key, ttlMs]);
        }
        const record: RecordJson<TRecord> = {
            [RECORD_MARK]: 1,
            value,
            ...(ttlMs !== undefined && { expiresAt: Date.now() + ttlMs })
        };
        return serialized(key, record);
    }

    // reads again in the queue. a set queued after the first read may have stored a live record. deleteIf()
    // keeps a record that another process wrote after this read
    async #deleteExpired(key: string): Promise<void> {
        await this.#write('delete', key, async () => {
            const read = await this.#driver.getVersioned(key);
            if (read !== undefined && this.#live(key, read.value) === undefined) {
                await this.#driver.deleteIf(key, read.version);
            }
        });
    }

    #read(key: string): Promise<string | undefined> {
        return this.#around('read', key, () => this.#updates.read(key, async () => this.#driver.get(key)));
    }

    #write<TResult>(
        operation: ExcludeStrict<KvEvent['operation'], 'read'>,
        key: string,
        task: () => Promise<TResult>
    ): Promise<TResult> {
        return this.#around(operation, key, () => this.#updates.run(key, task));
    }

    // a stored undefined comes back wrapped because get() and entries() delete the record when this returns undefined
    #live(key: string, raw: string | undefined): Pick<RecordJson<Stored<TRecord>>, 'value'> | undefined {
        if (raw === undefined) return undefined;
        const record = parsed(key, raw);
        const { expiresAt } = record;
        if (expiresAt === null || (expiresAt !== undefined && expiresAt <= Date.now())) return undefined;
        // justified: nothing can check `value` against TRecord because the type only exists at compile time
        return { value: record.value as Stored<TRecord> };
    }
}
