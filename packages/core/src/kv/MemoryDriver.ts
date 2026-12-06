import { SweepThrottle } from './SweepThrottle';

import type { KvEntry, KvVersioned, KvVersionedDriver } from '@seedcord/types';

interface Entry extends KvVersioned {
    expiresAt: number | undefined;
}

/**
 * The default `config.kv`. It keeps every key in a `Map` and loses them on restart. On serverless,
 * each running copy keeps its own.
 */
export class MemoryDriver implements KvVersionedDriver, Disposable {
    readonly #entries = new Map<string, Entry>();
    readonly #sweeps = new SweepThrottle();
    // shared by all keys. a per-key counter would restart after a delete and match a stale version
    #lastVersion = 0;

    public get(key: string): string | undefined {
        return this.getVersioned(key)?.value;
    }

    public set(key: string, value: string, ttlMs?: number): void {
        this.#maybeSweep();
        this.#lastVersion += 1;
        this.#entries.set(key, {
            value,
            version: String(this.#lastVersion),
            expiresAt: ttlMs === undefined ? undefined : Date.now() + ttlMs
        });
    }

    public getVersioned(key: string): KvVersioned | undefined {
        this.#maybeSweep();
        const entry = this.#live(key);
        return entry && { value: entry.value, version: entry.version };
    }

    public setIf(key: string, value: string, version: string | undefined, ttlMs?: number): boolean {
        if (this.getVersioned(key)?.version !== version) return false;
        this.set(key, value, ttlMs);
        return true;
    }

    public delete(key: string): void {
        this.#entries.delete(key);
    }

    public deleteIf(key: string, version: string): boolean {
        if (this.getVersioned(key)?.version !== version) return false;
        this.delete(key);
        return true;
    }

    public *entries(prefix: string): Iterable<KvEntry> {
        this.#maybeSweep();
        for (const key of this.#entries.keys()) {
            const entry = key.startsWith(prefix) ? this.#live(key) : undefined;
            if (entry) yield [key, entry.value];
        }
    }

    public [Symbol.dispose](): void {
        this.#entries.clear();
    }

    #live(key: string): Entry | undefined {
        const entry = this.#entries.get(key);
        if (entry?.expiresAt !== undefined && entry.expiresAt <= Date.now()) {
            this.#entries.delete(key);
            return undefined;
        }
        return entry;
    }

    #maybeSweep(): void {
        if (!this.#sweeps.due(Date.now())) return;
        for (const key of this.#entries.keys()) this.#live(key);
    }
}
