import { existsSync } from 'node:fs';

import { SeedcordErrorCode } from '@seedcord/errors';
import { SeedcordError } from '@seedcord/errors/internal';

import type { SeedcordErrorArguments } from '@seedcord/errors/internal';

type ConfigKey = SeedcordErrorArguments<SeedcordErrorCode.CliFileNotFound>[1];

export function assertConfigFileExists(file: string, key: ConfigKey): void {
    if (!existsSync(file)) throw new SeedcordError(SeedcordErrorCode.CliFileNotFound, [file, key]);
}
