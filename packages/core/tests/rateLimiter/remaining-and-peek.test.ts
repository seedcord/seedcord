import { describe, it, expect, beforeEach, afterEach, vi } from 'vite-plus/test';

import { KvRateLimiter } from '#src/rateLimiter/KvRateLimiter';
import { kvOf } from '#tests/utils/kvOf';
import { memoryRateLimiter } from '#tests/utils/memoryRateLimiter';
import { memoryWith } from '#tests/utils/memoryWith';

import type { MemoryDriver } from '#src/kv/MemoryDriver';
import type { KvVersioned, KvVersionedDriver } from '@seedcord/types';

// a slow backend lets a use expire after peek() reads it and before peek() counts it
function slowReads(records: MemoryDriver): Pick<KvVersionedDriver, 'get' | 'getVersioned'> {
    const getVersioned = (key: string): KvVersioned | undefined => {
        const read = records.getVersioned(key);
        vi.setSystemTime(Date.now() + 2);
        return read;
    };
    return { getVersioned, get: (key) => getVersioned(key)?.value };
}

describe('KvRateLimiter remaining semantics', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('reports one fewer remaining on charge than on peek for the same state', async () => {
        const limiter = memoryRateLimiter();
        const window = { windowMs: 1000, limit: 1 };

        // a fresh key shows the slot as still available because peek is advisory
        expect(await limiter.peek('user', window)).toMatchObject({ remaining: 1 });
        // consuming the slot leaves 0 because charge is exact
        expect(await limiter.charge('user', window)).toMatchObject({ remaining: 0 });
    });

    it('keeps peek remaining constant across repeated peeks because peek only reads', async () => {
        const limiter = memoryRateLimiter();
        const window = { windowMs: 1000, limit: 3 };

        expect(await limiter.peek('user', window)).toMatchObject({ remaining: 3 });
        expect(await limiter.peek('user', window)).toMatchObject({ remaining: 3 });
        expect(await limiter.peek('user', window)).toMatchObject({ remaining: 3 });
        expect(await limiter.charge('user', window)).toMatchObject({ remaining: 2 });
    });

    it('stops counting a use that expires while peek reads it', async () => {
        const limiter = new KvRateLimiter(kvOf(memoryWith(slowReads)));
        const window = { windowMs: 1000, limit: 2 };
        await limiter.charge('user', window);
        vi.advanceTimersByTime(500);
        await limiter.charge('user', window);

        vi.advanceTimersByTime(497);
        expect(await limiter.peek('user', window)).toMatchObject({ limited: false, remaining: 1 });
    });
});
