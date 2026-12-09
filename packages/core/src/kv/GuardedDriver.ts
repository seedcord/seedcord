import { SeedcordErrorCode, isSeedcordError } from '@seedcord/errors';
import { SeedcordError } from '@seedcord/errors/internal';

import type { KvEvent } from './KvEvent';
import type { SeedcordErrorArguments } from '@seedcord/errors/internal';
import type { KvDriver, KvEntry, KvVersioned, KvVersionedDriver } from '@seedcord/types';
import type { Promisable } from 'type-fest';

type Operation = SeedcordErrorArguments<SeedcordErrorCode.CoreKvDriverFailed>[0];

function translated(operation: Operation, key: string, error: unknown): unknown {
    if (isSeedcordError(error)) return error;
    return new SeedcordError(SeedcordErrorCode.CoreKvDriverFailed, [operation, key], { cause: error });
}

async function guard<TResult>(operation: Operation, key: string, run: () => Promisable<TResult>): Promise<TResult> {
    try {
        return await run();
    } catch (error) {
        throw translated(operation, key, error);
    }
}

function isVersioned(driver: KvDriver): driver is KvVersionedDriver {
    return 'getVersioned' in driver && 'setIf' in driver && 'deleteIf' in driver;
}

// update() over a plain driver reads and then writes because the driver doesn't store versions
class LastWriteWinsDriver implements KvVersionedDriver {
    constructor(private readonly driver: KvDriver) {}

    public get(key: string): Promisable<string | undefined> {
        return this.driver.get(key);
    }

    public set(key: string, value: string, ttlMs?: number): Promisable<void> {
        return this.driver.set(key, value, ttlMs);
    }

    public delete(key: string): Promisable<void> {
        return this.driver.delete(key);
    }

    public entries(prefix: string): AsyncIterable<KvEntry> | Iterable<KvEntry> {
        return this.driver.entries(prefix);
    }

    public async getVersioned(key: string): Promise<KvVersioned | undefined> {
        const value = await this.driver.get(key);
        return value === undefined ? undefined : { value, version: '' };
    }

    public async setIf(key: string, value: string, _version: string | undefined, ttlMs?: number): Promise<boolean> {
        await this.driver.set(key, value, ttlMs);
        return true;
    }

    public async deleteIf(key: string): Promise<boolean> {
        await this.driver.delete(key);
        return true;
    }
}

export type RunKv = <Result>(event: () => KvEvent, work: () => Promise<Result>) => Promise<Result>;

export class GuardedDriver implements KvVersionedDriver {
    private readonly driver: KvVersionedDriver;

    constructor(
        driver: KvDriver,
        private readonly run: RunKv,
        private readonly collection: KvEvent['collection']
    ) {
        this.driver = isVersioned(driver) ? driver : new LastWriteWinsDriver(driver);
    }

    public async get(key: string): Promise<string | undefined> {
        return this.guard('read', key, () => this.driver.get(key));
    }

    public async set(key: string, value: string, ttlMs?: number): Promise<void> {
        await this.guard('write', key, () => this.driver.set(key, value, ttlMs));
    }

    public async delete(key: string): Promise<void> {
        await this.guard('delete', key, () => this.driver.delete(key));
    }

    public async *entries(prefix: string): AsyncIterable<KvEntry> {
        try {
            for await (const entry of this.driver.entries(prefix)) yield entry;
        } catch (error) {
            throw translated('list', prefix, error);
        }
    }

    public async getVersioned(key: string): Promise<KvVersioned | undefined> {
        return this.guard('read', key, () => this.driver.getVersioned(key));
    }

    public async setIf(key: string, value: string, version: string | undefined, ttlMs?: number): Promise<boolean> {
        return this.guard('write', key, () => this.driver.setIf(key, value, version, ttlMs));
    }

    public async deleteIf(key: string, version: string): Promise<boolean> {
        return this.guard('delete', key, () => this.driver.deleteIf(key, version));
    }

    // a hook's next() rejects with the translated error because guard() runs inside the hook
    private guard<TResult>(
        operation: KvEvent['operation'],
        key: string,
        call: () => Promisable<TResult>
    ): Promise<TResult> {
        return this.run(
            () => ({ operation, collection: this.collection, key }),
            () => guard(operation, key, call)
        );
    }
}
