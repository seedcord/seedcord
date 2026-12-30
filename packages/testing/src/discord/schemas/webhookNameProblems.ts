import { broken } from './problems';

import type { Broken } from './problems';

const RESERVED_PART = /discord|clyde/i;
const RESERVED_NAMES = new Set(['everyone', 'here']);

export function* webhookNameProblems(field: string, name = ''): Broken {
    const part = RESERVED_PART.exec(name)?.[0];
    if (part !== undefined) {
        yield broken([field], 'USERNAME_INVALID_CONTAINS', `Username cannot contain "${part.toLowerCase()}"`);
    }
    if (RESERVED_NAMES.has(name)) yield broken([field], 'USERNAME_INVALID', `Username cannot be "${name}"`);
}
