import { SeedcordErrorCode } from '@seedcord/errors';
import { SeedcordError } from '@seedcord/errors/internal';
import { asError } from '@seedcord/utils/internal';

import { Refusal } from '#src/discord/Refusal';

// for something that the test sets up. Discord's refusal then means that the test has a mistake
export function requireAccepted<Result>(what: string, apply: () => Result): Result {
    try {
        return apply();
    } catch (error) {
        throw refusedError(what, error);
    }
}

export function refusedError(what: string, error: unknown): Error {
    if (!(error instanceof Refusal)) return asError(error);
    const reason = `Discord doesn't accept ${what}. It would answer ${error.summary}`;
    return new SeedcordError(SeedcordErrorCode.TestingSetupInvalid, [reason], { cause: error });
}
