import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { SeedcordErrorCode } from '@seedcord/errors';
import Keyv from 'keyv';
import { createStorage } from 'unstorage';
import fsDriver from 'unstorage/drivers/fs';
import { createStorage as createStorageV1 } from 'unstorage-v1';
import fsDriverV1 from 'unstorage-v1/drivers/fs';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, expectTypeOf, it, vi } from 'vite-plus/test';

import { D1Driver } from '#src/kv/D1Driver';
import { KeyvDriver } from '#src/kv/KeyvDriver';
import { MemoryDriver } from '#src/kv/MemoryDriver';
import { UnstorageDriver } from '#src/kv/UnstorageDriver';
import { kvOf } from '#tests/utils/kvOf';

import { localD1 } from './localD1';

import type { KvCollection } from '#src/kv/KvCollection';
import type { D1Database } from '@cloudflare/workers-types';
import type { Config } from '@seedcord/types';

interface Job {
    task: string;
    runAt: Date;
    data: { userId: string; tags: string[] };
}

interface Case {
    name: string;
    // a second call opens the same backing data, the way a restarted bot would
    open: () => NonNullable<Config['kv']>;
    persists: boolean;
}

const fsRoot = mkdtempSync(path.join(tmpdir(), 'seedcord-kv-'));
const fsBase = path.join(fsRoot, 'fs');
const fsBaseV1 = path.join(fsRoot, 'fs-v1');
afterAll(() => rmSync(fsRoot, { recursive: true, force: true }));

let d1: D1Database;
beforeAll(async () => {
    const local = await localD1();
    d1 = local.database;
    return async () => local[Symbol.asyncDispose]();
});

const memory = new MemoryDriver();
const keyvMemory = new KeyvDriver(new Keyv());
const unstorageMemory = new UnstorageDriver(createStorage());
const unstorageV1Memory = new UnstorageDriver(createStorageV1());

const cases: Case[] = [
    { name: 'MemoryDriver', open: () => memory, persists: false },
    { name: 'Keyv over a Map', open: () => keyvMemory, persists: false },
    { name: 'unstorage memory', open: () => unstorageMemory, persists: false },
    {
        name: 'unstorage fs',
        open: () => new UnstorageDriver(createStorage({ driver: fsDriver({ base: fsBase }) })),
        persists: true
    },
    { name: 'unstorage 1.x memory', open: () => unstorageV1Memory, persists: false },
    {
        name: 'unstorage 1.x fs',
        open: () => new UnstorageDriver(createStorageV1({ driver: fsDriverV1({ base: fsBaseV1 }) })),
        persists: true
    },
    { name: 'D1Driver', open: () => new D1Driver(d1), persists: true }
];

const job: Job = { task: 'Reminder', runAt: new Date(0), data: { userId: '1', tags: ['a', 'b'] } };

describe.each(cases)('$name', ({ open, persists }) => {
    it('round-trips a record through JSON', async () => {
        const jobs = kvOf(open(), ['plugins', 'tasks']).collection<Job>('job');
        await jobs.set('abc', job);

        const read = await jobs.get('abc');
        expectTypeOf(read).toEqualTypeOf<
            { task: string; runAt: string; data: { userId: string; tags: string[] } } | undefined
        >();
        expect(read).toEqual({ ...job, runAt: '1970-01-01T00:00:00.000Z' });
    });

    it('lists only its own records', async () => {
        const driver = open();
        await kvOf(driver, ['plugins', 'a']).collection<number>('job').set('1', 1);
        await kvOf(driver, ['plugins', 'a']).collection<number>('jobs').set('2', 2);
        await kvOf(driver, ['plugins', 'a']).collection<number>('job:settings').set('3', 3);
        await kvOf(driver, ['plugins', 'b']).collection<number>('job').set('4', 4);

        const entries = await Array.fromAsync(kvOf(driver, ['plugins', 'a']).collection<number>('job').entries());
        expect(entries).toEqual([['1', 1]]);
    });

    it('keeps every id as written', async () => {
        const ids = [
            'a:b',
            'a::b',
            'a%3Ab',
            'x/y',
            String.raw`x\y`,
            'q',
            'q?z',
            '..',
            '.',
            '',
            'end$',
            ':lead',
            'trail:'
        ];
        const names = kvOf(open()).collection<string>('id');
        await Promise.all(ids.map(async (id) => names.set(id, `value of ${id}`)));

        expect(await Promise.all(ids.map(async (id) => names.get(id)))).toEqual(ids.map((id) => `value of ${id}`));
        const listed = await Array.fromAsync(names.entries());
        expect(listed.map(([id]) => id).toSorted()).toEqual(ids.toSorted());
    });

    it('returns a stored string exactly as written', async () => {
        const driver = open();
        await driver.set('raw', 'plain text');
        expect(await driver.get('raw')).toBe('plain text');
    });

    it('deletes', async () => {
        const flags = kvOf(open()).collection<boolean>('flag');
        await flags.set('x', true);
        await flags.delete('x');
        expect(await flags.get('x')).toBeUndefined();
    });

    it('runs concurrent updates on one key one after another', async () => {
        const counts = kvOf(open()).collection<number>('count');
        const bump = async (): Promise<number> => counts.update('runs', (n) => (n ?? 0) + 1);

        const results = await Promise.all([bump(), bump(), bump(), bump(), bump()]);
        expect(results.toSorted()).toEqual([1, 2, 3, 4, 5]);
        expect(await counts.get('runs')).toBe(5);
    });

    it('keeps a delete that arrives while an update runs', async () => {
        const counts = kvOf(open()).collection<number>('race');
        await counts.set('k', 5);

        await Promise.all([counts.update('k', (n) => (n ?? 0) + 1), counts.delete('k')]);
        expect(await counts.get('k')).toBeUndefined();
    });

    it.runIf(persists)('reads what an earlier instance wrote', async () => {
        await kvOf(open()).collection<string>('restart').set('k', 'kept');
        expect(await kvOf(open()).collection<string>('restart').get('k')).toBe('kept');
    });

    describe('with a ttl', () => {
        beforeEach(() => vi.useFakeTimers({ toFake: ['Date'] }));
        afterEach(() => vi.useRealTimers());

        it('expires the key once the ttl passes, and deletes it on the next read', async () => {
            const driver = open();
            const kv = kvOf(driver).collection<string>('ttl');
            await kv.set('read', 'v', 1000);
            await kv.set('listed', 'v', 1000);
            expect(await kv.get('read')).toBe('v');

            vi.setSystemTime(Date.now() + 1000);
            expect(await kv.get('read')).toBeUndefined();
            expect(await Array.fromAsync(kv.entries())).toEqual([]);
            expect(await Array.fromAsync(driver.entries('app:ttl:'))).toEqual([]);
        });

        it('keeps a set that arrives while a read deletes the expired record', async () => {
            const kv = kvOf(open()).collection<string>('ttl-race');
            await kv.set('k', 'old', 1000);
            vi.setSystemTime(Date.now() + 1000);

            await Promise.all([kv.get('k'), kv.set('k', 'new')]);
            expect(await kv.get('k')).toBe('new');
        });

        it('updates a record after its ttl passes, starting from undefined', async () => {
            const counts = kvOf(open()).collection<number>('ttl-update');
            await counts.set('k', 5, 1000);
            vi.setSystemTime(Date.now() + 1000);

            await expect(counts.update('k', (n) => (n ?? 0) + 1)).resolves.toBe(1);
            await expect(counts.get('k')).resolves.toBe(1);
        });

        it('takes a ttl computed from the stored value', async () => {
            const kv = kvOf(open()).collection<number>('ttl-fn');
            await kv.update(
                'k',
                () => 5,
                (seconds) => seconds * 1000
            );

            vi.setSystemTime(Date.now() + 4999);
            expect(await kv.get('k')).toBe(5);
            vi.setSystemTime(Date.now() + 1);
            expect(await kv.get('k')).toBeUndefined();
        });
    });
});

describe('KeyvDriver', () => {
    it('throws on entries() when the Keyv store cannot list its keys', async () => {
        const store = new Map<string, unknown>();
        // memcache can't list its keys either
        const unlistable = {
            get: (key: string) => Promise.resolve(store.get(key)),
            set: (key: string, value: unknown) => Promise.resolve(store.set(key, value)),
            delete: (key: string) => Promise.resolve(store.delete(key)),
            clear: () => Promise.resolve(store.clear())
        };
        const jobs = kvOf(new KeyvDriver(new Keyv({ store: unlistable }))).collection<number>('job');
        await jobs.set('1', 1);

        await expect(Array.fromAsync(jobs.entries())).rejects.toMatchObject({
            code: SeedcordErrorCode.CoreKvKeysUnsupported
        });
    });

    it('throws when Keyv reports a failed write', async () => {
        const down = (): Promise<never> => Promise.reject(new Error('store down'));
        const keyv = new Keyv({ store: { get: down, set: down, delete: down, clear: down } });
        // once an 'error' listener exists, Keyv resolves a failed set() to false
        keyv.on('error', () => undefined);
        const jobs = kvOf(new KeyvDriver(keyv)).collection<number>('job');

        await expect(jobs.set('1', 1)).rejects.toMatchObject({ code: SeedcordErrorCode.CoreKvDriverFailed });
    });
});

describe('a driver that throws', () => {
    it('surfaces as CoreKvDriverFailed, with what it threw as the cause', async () => {
        const down = new Error('store down');
        const records = new MemoryDriver();
        const driver: NonNullable<Config['kv']> = {
            get: () => {
                throw down;
            },
            set: (key, value) => records.set(key, value),
            delete: (key) => records.delete(key),
            entries: (prefix) => records.entries(prefix),
            [Symbol.dispose]: () => undefined
        };
        const counts = kvOf(driver).collection<number>('count');

        await expect(counts.update('k', (n) => (n ?? 0) + 1)).rejects.toMatchObject({
            code: SeedcordErrorCode.CoreKvDriverFailed,
            cause: down
        });
    });

    it('leaves the key usable for calls queued after a failed set', async () => {
        const down = new Error('store down');
        let failNextSet = true;
        class FlakyDriver extends MemoryDriver {
            public override set(key: string, value: string, ttlMs?: number): void {
                if (!failNextSet) return super.set(key, value, ttlMs);
                failNextSet = false;
                throw down;
            }
        }
        const notes = kvOf(new FlakyDriver()).collection<string>('note');

        const failed = notes.set('k', 'lost');
        const reading = notes.get('k');
        const writing = notes.set('k', 'kept');

        await expect(failed).rejects.toMatchObject({ cause: down });
        await expect(reading).resolves.toBeUndefined();
        await writing;
        await expect(notes.get('k')).resolves.toBe('kept');
    });
});

describe('a record that JSON cannot hold', () => {
    it('throws CoreKvUnserializable on set, with what JSON.stringify threw as the cause', async () => {
        interface Loop {
            self?: Loop;
        }
        const loop: Loop = {};
        loop.self = loop;
        const loops = kvOf(new MemoryDriver()).collection<Loop>('loop');

        await expect(loops.set('k', loop)).rejects.toMatchObject({
            code: SeedcordErrorCode.CoreKvUnserializable,
            cause: { name: 'TypeError' }
        });
    });

    it('keeps a record stored as undefined after get() reads it', async () => {
        const notes = kvOf(new MemoryDriver()).collection<string | undefined>('note');

        await notes.set('k', undefined);

        await expect(notes.get('k')).resolves.toBeUndefined();
        await expect(Array.fromAsync(notes.entries())).resolves.toEqual([['k', undefined]]);
    });

    it.each([Infinity, Number.NaN])('throws CoreKvTtlInvalid on a ttl of %s', async (ttlMs) => {
        const notes = kvOf(new MemoryDriver()).collection<string>('note');

        await expect(notes.set('k', 'v', ttlMs)).rejects.toMatchObject({ code: SeedcordErrorCode.CoreKvTtlInvalid });
        await expect(
            notes.update(
                'k',
                () => 'v',
                () => ttlMs
            )
        ).rejects.toMatchObject({
            code: SeedcordErrorCode.CoreKvTtlInvalid
        });
    });
});

describe('the record that a kv collection stores', () => {
    it('has the __seedcord marker', async () => {
        const driver = new MemoryDriver();
        await kvOf(driver).collection<string>('note').set('k', 'whole');

        const stored = [...driver.entries('')].map(([, raw]) => JSON.parse(raw) as unknown);

        expect(stored).toEqual([{ __seedcord: 1, value: 'whole' }]);
    });
});

describe("a stored record that a kv collection can't parse", () => {
    async function storedAs(raw: string): Promise<KvCollection<string>> {
        const driver = new MemoryDriver();
        const notes = kvOf(driver).collection<string>('note');
        await notes.set('k', 'whole');
        for (const [key] of driver.entries('')) driver.set(key, raw);
        return notes;
    }

    it('throws CoreKvUnparsable from get, update, and entries when the text is cut off', async () => {
        // what unstorage's fs driver returns while another process is still writing the file without `atomic`
        const notes = await storedAs('{"value":"who');

        const unparsable = { code: SeedcordErrorCode.CoreKvUnparsable, cause: { name: 'SyntaxError' } };
        await expect(notes.get('k')).rejects.toMatchObject(unparsable);
        await expect(notes.update('k', (note) => `${note}!`)).rejects.toMatchObject(unparsable);
        await expect(Array.fromAsync(notes.entries())).rejects.toMatchObject(unparsable);
    });

    it('reads a record with a null expiresAt as expired, which earlier versions wrote for an Infinity ttl', async () => {
        const notes = await storedAs('{"value":"whole","expiresAt":null}');

        await expect(notes.get('k')).resolves.toBeUndefined();
    });

    it('reads a record that also has a field from a newer version', async () => {
        const notes = await storedAs('{"__seedcord":1,"value":"whole","createdAt":1}');

        await expect(notes.get('k')).resolves.toBe('whole');
    });

    it('reads a marked record that holds undefined and a field from a newer version', async () => {
        const notes = await storedAs('{"__seedcord":1,"createdAt":1}');

        await expect(Array.fromAsync(notes.entries())).resolves.toEqual([['k', undefined]]);
    });

    it.each([
        'null',
        '[]',
        '{"name":"other app"}',
        '{"name":"other app","expiresAt":1}',
        '{"value":"whole","expiresAt":"soon"}'
    ])('throws CoreKvNotARecord and keeps the record when it reads %s', async (raw) => {
        const notes = await storedAs(raw);
        const notARecord = { code: SeedcordErrorCode.CoreKvNotARecord };

        await expect(notes.get('k')).rejects.toMatchObject(notARecord);
        // a deleted record would read back as undefined
        await expect(notes.get('k')).rejects.toMatchObject(notARecord);
    });
});

describe('a driver that writes in two steps', () => {
    it('reads the finished record when a get or an entries call arrives during a set', async () => {
        const records = new Map<string, string>();
        const writeStarted = Promise.withResolvers<undefined>();
        const finishWrite = Promise.withResolvers<undefined>();
        const yieldListed = Promise.withResolvers<undefined>();
        const driver: NonNullable<Config['kv']> = {
            get: (key) => records.get(key),
            set: async (key, value) => {
                records.set(key, '');
                writeStarted.resolve(undefined);
                await finishWrite.promise;
                records.set(key, value);
            },
            delete: (key) => void records.delete(key),
            // holds each value it read until the test lets it go, to let a write finish in between
            entries: async function* () {
                for (const [key, value] of records) {
                    await yieldListed.promise;
                    yield [key, value];
                }
            },
            [Symbol.asyncDispose]: () => Promise.resolve()
        };
        const notes = kvOf(driver).collection<string>('note');

        const writing = notes.set('k', 'finished');
        await writeStarted.promise;
        const reading = notes.get('k');
        const listing = Array.fromAsync(notes.entries());
        finishWrite.resolve(undefined);
        await writing;
        yieldListed.resolve(undefined);

        await expect(reading).resolves.toBe('finished');
        await expect(listing).resolves.toEqual([['k', 'finished']]);
    });

    it('runs gets of one key together and makes a set wait for them, even when one fails', async () => {
        const records = new Map<string, string>();
        const finishReads = Promise.withResolvers<undefined>();
        const down = new Error('down');
        let readsStarted = 0;
        const driver: NonNullable<Config['kv']> = {
            get: async (key) => {
                readsStarted += 1;
                if (readsStarted === 2) throw down;
                await finishReads.promise;
                return records.get(key);
            },
            set: (key, value) => void records.set(key, value),
            delete: (key) => void records.delete(key),
            entries: () => records,
            [Symbol.asyncDispose]: () => Promise.resolve()
        };
        const notes = kvOf(driver).collection<string>('note');
        // reads the map directly because notes.get() would wait for the queued set. join('') needs the map to hold one key
        const storedValue = (): unknown =>
            (JSON.parse(records.values().toArray().join('')) as { value: unknown }).value;
        await notes.set('k', 'old');

        const stillReading = notes.get('k');
        await expect(notes.get('k')).rejects.toMatchObject({ cause: down });
        const writing = notes.set('k', 'new');
        await new Promise((resolve) => setImmediate(resolve));
        expect(storedValue()).toBe('old');

        finishReads.resolve(undefined);
        await writing;

        await expect(stillReading).resolves.toBe('old');
        expect(storedValue()).toBe('new');
    });
});

describe('UnstorageDriver', () => {
    it('passes Cloudflare KV a ttl of at least 60 seconds', async () => {
        const ttls: (number | undefined)[] = [];
        const storage = {
            getItemRaw: () => Promise.resolve(null),
            setItemRaw: (_key: string, _value: string, opts?: { ttl?: number }) => {
                ttls.push(opts?.ttl);
                return Promise.resolve();
            },
            removeItem: () => Promise.resolve(),
            getKeys: () => Promise.resolve([]),
            dispose: () => Promise.resolve()
        };
        const driver = new UnstorageDriver(storage);

        await driver.set('short', 'v', 30_000);
        await driver.set('long', 'v', 90_500);
        await driver.set('forever', 'v');

        expect(ttls).toEqual([60, 91, undefined]);
    });
});
