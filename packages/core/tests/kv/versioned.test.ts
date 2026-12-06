import { SeedcordErrorCode } from '@seedcord/errors';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { D1Driver } from '#src/kv/D1Driver';
import { Kv } from '#src/kv/Kv';
import { MemoryDriver } from '#src/kv/MemoryDriver';
import { memoryWith } from '#tests/utils/memoryWith';

import { localD1 } from './localD1';

import type { KvCollection } from '#src/kv/KvCollection';
import type { D1Database, D1PreparedStatement, D1Result } from '@cloudflare/workers-types';
import type { KvVersionedDriver } from '@seedcord/types';

interface VersionedCase {
    name: string;
    open: () => KvVersionedDriver & Disposable;
}

let d1: D1Database;
beforeAll(async () => {
    const local = await localD1();
    d1 = local.database;
    return async () => local[Symbol.asyncDispose]();
});

const versionedCases: VersionedCase[] = [
    { name: 'MemoryDriver', open: () => new MemoryDriver() },
    { name: 'D1Driver', open: () => new D1Driver(d1) }
];

describe.each(versionedCases)('$name, shared by two processes', ({ open }) => {
    function processes(): [KvCollection<number>, KvCollection<number>] {
        const driver = open();
        // two Kv instances don't share a queue, the same as two processes
        return [new Kv(driver).collection<number>('shared'), new Kv(driver).collection<number>('shared')];
    }

    it('keeps every update when both update one key at once', async () => {
        const [first, second] = processes();
        const bumps = Array.from({ length: 10 }, async (_, i) =>
            (i % 2 === 0 ? first : second).update('runs', (n) => (n ?? 0) + 1)
        );

        const results = await Promise.all(bumps);
        expect(results.toSorted((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
        expect(await first.get('runs')).toBe(10);
    });

    it('deletes with deleteIf() only while the key holds the version that it read', async () => {
        const driver = open();
        await driver.set('pick', 'old');
        const old = await driver.getVersioned('pick');
        await driver.set('pick', 'new');
        const current = await driver.getVersioned('pick');
        if (!old || !current) throw new Error('getVersioned() lost a record that set() just wrote');

        expect(await driver.deleteIf('pick', old.version)).toBe(false);
        expect(await driver.get('pick')).toBe('new');
        expect(await driver.deleteIf('pick', current.version)).toBe(true);
        expect(await driver.get('pick')).toBeUndefined();
    });
});

describe('D1Driver sweep', () => {
    beforeEach(() => vi.useFakeTimers({ toFake: ['Date'] }));
    afterEach(() => vi.useRealTimers());

    it('deletes expired rows from the table once a write runs a minute later', async () => {
        const driver = new D1Driver(d1, { table: 'sweep_kv' });
        const rows = async (): Promise<number | undefined> => {
            const counted = await driver.database.prepare('SELECT COUNT(*) AS n FROM sweep_kv').first<{ n: number }>();
            return counted?.n;
        };
        await driver.set('expires', 'v', 1000);
        await driver.set('stays', 'v');
        vi.setSystemTime(Date.now() + 61 * 1000);

        await driver.set('trigger', 'v');

        await expect(rows()).resolves.toBe(2);
    });
});

describe('a versioned driver that throws', () => {
    it('surfaces as CoreKvDriverFailed, with what it threw as the cause', async () => {
        const down = new Error('store down');
        class DownDriver extends MemoryDriver {
            public override setIf(): never {
                throw down;
            }
        }
        const counts = new Kv(new DownDriver()).collection<number>('count');

        await expect(counts.update('k', (n) => (n ?? 0) + 1)).rejects.toMatchObject({
            code: SeedcordErrorCode.CoreKvDriverFailed,
            cause: down
        });
    });
});

describe('a versioned driver that another process always writes first', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('waits between retries, then throws CoreKvUpdateContended once update() runs out of them', async () => {
        const setIf = vi.fn(() => false);
        class ContendedDriver extends MemoryDriver {
            public override setIf = setIf;
        }
        const counts = new Kv(new ContendedDriver()).collection<number>('count');

        const failed = counts.update('k', (n) => (n ?? 0) + 1).catch((error: unknown) => error);
        await vi.advanceTimersByTimeAsync(0);
        expect(setIf).toHaveBeenCalledTimes(1);

        await vi.runAllTimersAsync();
        expect(await failed).toMatchObject({ code: SeedcordErrorCode.CoreKvUpdateContended });
        expect(setIf).toHaveBeenCalledTimes(50);
    });
});

describe('a versioned driver that keeps expired records', () => {
    beforeEach(() => vi.useFakeTimers({ toFake: ['Date'] }));
    afterEach(() => vi.useRealTimers());

    it('keeps a record that another process writes while get() deletes the expired one', async () => {
        let otherProcess: (() => Promise<void>) | undefined;
        const runOtherProcess = async (): Promise<void> => {
            const write = otherProcess;
            otherProcess = undefined;
            await write?.();
        };
        // get() still reads the expired record because these writes leave out the ttl. deleteIf() must not
        // delete the record that the other process writes after get() reads
        const driver = memoryWith((records) => ({
            set: (key, value) => records.set(key, value),
            setIf: (key, value, version) => records.setIf(key, value, version),
            delete: async (key) => {
                await runOtherProcess();
                records.delete(key);
            },
            deleteIf: async (key, version) => {
                await runOtherProcess();
                return records.deleteIf(key, version);
            }
        }));
        const first = new Kv(driver).collection<string>('note');
        const second = new Kv(driver).collection<string>('note');
        await first.set('k', 'old', 1000);
        vi.setSystemTime(Date.now() + 1000);

        otherProcess = async () => second.set('k', 'fresh');
        await expect(first.get('k')).resolves.toBeUndefined();

        await expect(second.get('k')).resolves.toBe('fresh');
    });
});

describe('D1Driver', () => {
    it('keeps the records of two bots apart when each one has its own table', async () => {
        const production = new Kv(new D1Driver(d1)).collection<string>('note');
        const staging = new Kv(new D1Driver(d1, { table: 'staging_kv' })).collection<string>('note');

        await production.set('k', 'production');
        await staging.set('k', 'staging');

        await expect(production.get('k')).resolves.toBe('production');
        await expect(staging.get('k')).resolves.toBe('staging');
    });

    it('reads only the rows of the listed collection', async () => {
        const reads = { rows: 0 };
        // d1 bills for every row that a query reads. meta.rows_read counts them
        class CountedStatement {
            public constructor(private readonly statement: D1PreparedStatement) {}
            public bind(...values: (string | number | null)[]): CountedStatement {
                return new CountedStatement(this.statement.bind(...values));
            }
            public async first<TRow>(): Promise<TRow | null> {
                return this.statement.first<TRow>();
            }
            public async run(): Promise<D1Result> {
                return this.statement.run();
            }
            public async all<TRow>(): Promise<D1Result<TRow>> {
                const result = await this.statement.all<TRow>();
                reads.rows += result.meta.rows_read;
                return result;
            }
        }
        const kv = new Kv(
            new D1Driver(
                { prepare: (query: string) => new CountedStatement(d1.prepare(query)) },
                { table: 'listing_kv' }
            )
        );
        const others = kv.collection<number>('other');
        await Promise.all(Array.from({ length: 50 }, async (_, i) => others.set(String(i), i)));
        const listed = kv.collection<number>('listed');
        await listed.set('a', 1);
        await listed.set('b', 2);

        await expect(Array.fromAsync(listed.entries())).resolves.toHaveLength(2);
        expect(reads.rows).toBeLessThanOrEqual(3);
    });

    it('takes an SQL keyword as a table name', async () => {
        const notes = new Kv(new D1Driver(d1, { table: 'order' })).collection<string>('note');

        await notes.set('k', 'kept');

        await expect(notes.get('k')).resolves.toBe('kept');
    });

    it.each(['', 'kv; DROP TABLE seedcord_kv', '1kv', 'my-kv', 'sqlite_kv', 'SQLite_kv', '_cf_kv'])(
        'throws CoreKvTableNameInvalid for %j',
        (table) => {
            expect(() => new D1Driver(d1, { table })).toThrow(
                expect.objectContaining({ code: SeedcordErrorCode.CoreKvTableNameInvalid })
            );
        }
    );
});
