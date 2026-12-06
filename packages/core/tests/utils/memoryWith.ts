import { MemoryDriver } from '#src/kv/MemoryDriver';

import type { KvVersionedDriver } from '@seedcord/types';

// a MemoryDriver with some methods swapped, to fake a slow or racing backend
export function memoryWith(
    swap: (records: MemoryDriver) => Partial<KvVersionedDriver>
): KvVersionedDriver & Disposable {
    const records = new MemoryDriver();
    return {
        get: (key) => records.get(key),
        set: (key, value, ttlMs) => records.set(key, value, ttlMs),
        delete: (key) => records.delete(key),
        entries: (prefix) => records.entries(prefix),
        getVersioned: (key) => records.getVersioned(key),
        setIf: (key, value, version, ttlMs) => records.setIf(key, value, version, ttlMs),
        deleteIf: (key, version) => records.deleteIf(key, version),
        [Symbol.dispose]: () => records[Symbol.dispose](),
        ...swap(records)
    };
}
