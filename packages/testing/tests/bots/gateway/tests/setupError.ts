import { SeedcordErrorCode } from '@seedcord/gateway';
import { expect } from 'vitest';

export function setupError(part: string): Error {
    return expect.objectContaining({
        code: SeedcordErrorCode.TestingSetupInvalid,
        message: expect.stringContaining(part) as string
    }) as Error;
}
