import { MemoryDriver } from '#src/kv/MemoryDriver';
import { KvRateLimiter } from '#src/rateLimiter/KvRateLimiter';
import { kvOf } from '#tests/utils/kvOf';

import type { IRateLimiter } from '@seedcord/types';

export function memoryRateLimiter(): IRateLimiter {
    return new KvRateLimiter(kvOf(new MemoryDriver()));
}
