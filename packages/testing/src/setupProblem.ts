import { SeedcordErrorCode } from '@seedcord/errors';
import { SeedcordError } from '@seedcord/errors/internal';

export function setupProblem(reason: string): SeedcordError {
    return new SeedcordError(SeedcordErrorCode.TestingSetupInvalid, [reason]);
}
