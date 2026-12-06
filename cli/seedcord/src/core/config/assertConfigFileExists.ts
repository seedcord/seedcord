import { existsSync } from 'node:fs';

import { SeedcordErrorCode } from '@seedcord/errors';
import { SeedcordError } from '@seedcord/errors/internal';

export function assertConfigFileExists(file: string, key: string): void {
    if (!existsSync(file)) throw new SeedcordError(SeedcordErrorCode.CliFileNotFound, [file, key]);
}
