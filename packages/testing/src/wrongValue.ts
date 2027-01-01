import { SeedcordErrorCode } from '@seedcord/errors';
import { SeedcordTypeError } from '@seedcord/errors/internal';

// a test can still pass the wrong type because Vitest doesn't check types
export function wrongValue(
    what: string,
    expected: string,
    got: unknown,
    ...advice: readonly string[]
): SeedcordTypeError {
    const problem = `${what} has to be ${expected}. This test passed ${describeValue(got)}.`;
    return new SeedcordTypeError(SeedcordErrorCode.TestingSetupInvalid, [[problem, ...advice].join(' ')]);
}

function describeValue(got: unknown): string {
    // usually comes from a find() that didn't match
    if (got === undefined) return 'undefined';
    return got === '' ? 'an empty string' : 'something else';
}
