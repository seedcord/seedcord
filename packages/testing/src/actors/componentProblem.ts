import { SeedcordErrorCode } from '@seedcord/errors';
import { SeedcordError } from '@seedcord/errors/internal';

export function componentProblem(component: string, reason: string): SeedcordError {
    return new SeedcordError(SeedcordErrorCode.TestingComponentUnusable, [component, reason]);
}
