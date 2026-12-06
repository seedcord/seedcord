import { isCI } from '@seedcord/utils/internal';
import { detectAgent } from 'std-env';

import type { UsageEvent } from './usageEvent';

// std-env's isAgent reads the env once on import. detectAgent reads it on each call
export function ranBy(): UsageEvent['ranBy'] {
    if (detectAgent().name !== undefined) return 'agent';
    return isCI() ? 'ci' : 'person';
}
