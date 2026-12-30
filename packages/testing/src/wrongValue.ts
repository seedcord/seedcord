import { SeedcordErrorCode } from '@seedcord/errors';
import { SeedcordTypeError } from '@seedcord/errors/internal';

// a test can still pass the wrong type because Vitest doesn't check types
export function wrongValue(
    what: string,
    expected: string,
    got: unknown,
    ...advice: readonly string[]
): SeedcordTypeError {
    // undefined usually comes from a find() that didn't match
    const passed = got === undefined ? 'undefined' : 'something else';
    const problem = `${what} has to be ${expected}. This test passed ${passed}.`;
    return new SeedcordTypeError(SeedcordErrorCode.TestingSetupInvalid, [[problem, ...advice].join(' ')]);
}
