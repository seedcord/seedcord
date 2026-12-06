import type { Promisable } from 'type-fest';

/**
 * The backend behind `config.kv`. A driver only stores and returns strings because seedcord turns
 * every value into JSON before it calls the driver. Each method may return its result directly or as
 * a promise.
 *
 * `config.kv` also requires `Disposable` or `AsyncDisposable` on the driver. A node bot calls it
 * after the last shutdown phase to close the backend.
 *
 * @example
 * ```ts
 * class SqliteDriver implements KvDriver, Disposable { ... }
 * class RedisDriver implements KvDriver, AsyncDisposable { ... }
 * ```
 */
export interface KvDriver {
    get(key: string): Promisable<string | undefined>;
    /** @param ttlMs - The backend may delete the key after this many milliseconds. Seedcord checks the expiry on read either way. */
    set(key: string, value: string, ttlMs?: number): Promisable<void>;
    delete(key: string): Promisable<void>;
    /** Every key that starts with `prefix`, prefix included, with its value. Throw if the backend can't list its keys. */
    entries(prefix: string): AsyncIterable<KvEntry> | Iterable<KvEntry>;
}

/** A key and the string stored under it as {@link KvDriver.entries} yields them. */
export type KvEntry = [key: string, value: string];

/**
 * Extends {@link KvDriver} with writes that check the key first. `setIf()` writes only if the key still has
 * the version you read, or is still missing when you found it missing.
 * With one in `config.kv`, a collection's `update()` doesn't lose a change when several processes or
 * Workers isolates share the backend. `update()` reads with `getVersioned()`, then writes with `setIf()`. It
 * reads again when `setIf()` resolves to `false`.
 *
 * The version is any string your backend can compare, like a random id saved beside the value, a row
 * version, or an etag. Every write has to change it, a plain `set()` included. Don't reuse a version after
 * you delete a key. An old version would then match the new record.
 *
 * @example
 * ```ts
 * class RedisDriver implements KvVersionedDriver, AsyncDisposable { ... }
 * ```
 */
export interface KvVersionedDriver extends KvDriver {
    /** `update()` hands the version back to `setIf()`, which refuses the write if another process changed the key. */
    getVersioned(key: string): Promisable<KvVersioned | undefined>;
    /**
     * Writes `value` only if the version under `key` is still `version`. An undefined `version` means the
     * key has to be missing. Treat a key that your `getVersioned()` hides as expired as missing too.
     * Otherwise `update()` can't write over an expired record. Resolves to whether it wrote.
     *
     * @param ttlMs - The backend may delete the key after this many milliseconds. Seedcord checks the expiry on read either way.
     */
    setIf(key: string, value: string, version: string | undefined, ttlMs?: number): Promisable<boolean>;
    /**
     * Deletes `key` only if its version is still `version`. Resolves to whether it deleted. A collection
     * calls it to remove an expired record without removing a newer one that another process wrote.
     */
    deleteIf(key: string, version: string): Promisable<boolean>;
}

/** A stored value with the version that {@link KvVersionedDriver.setIf} checks before it writes. */
export interface KvVersioned {
    value: string;
    version: string;
}

/**
 * Register your driver's type here to read it back with its full type from `core.kv.driver`. Once
 * you register one, `config.kv` becomes required and only takes that type. Declare it on the package
 * your bot imports from, `@seedcord/gateway` or `@seedcord/http`.
 *
 * @example
 * ```ts
 * // src/kv.ts
 * export const driver = new KeyvDriver(new Keyv(new KeyvSqlite('sqlite://./kv.sqlite')));
 *
 * declare module '@seedcord/gateway' {
 *     interface KvTypes {
 *         driver: typeof driver;
 *     }
 * }
 * ```
 */
export interface KvTypes {}
