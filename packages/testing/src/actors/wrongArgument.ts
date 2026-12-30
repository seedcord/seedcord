import { wrongValue } from '#src/wrongValue';

import type { SeedcordTypeError } from '@seedcord/errors/internal';

export function wrongArgument(
    position: 'first' | 'second',
    expected: string,
    got: unknown,
    ...advice: readonly string[]
): SeedcordTypeError {
    return wrongValue(`The ${position} argument`, expected, got, ...advice);
}

export function isTextOrHas(key: string, value: unknown): boolean {
    return typeof value === 'string' || (typeof value === 'object' && value !== null && key in value);
}
