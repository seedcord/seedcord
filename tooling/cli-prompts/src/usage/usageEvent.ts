import { z } from 'zod/v4';

import {
    FIRST_PARTY_PLUGINS,
    MAX_CODES_PER_RUN,
    MAX_DURATION_MS,
    PACKAGE_MANAGERS,
    PLATFORMS,
    USAGE_COMMANDS,
    UUID
} from './usageFields';

// every SeedcordErrorCode has four digits. the Worker accepts codes newer than its deploy
const MIN_ERROR_CODE = 1000;
const MAX_ERROR_CODE = 9999;
const MAX_VERSION_LENGTH = 64;

const version = z
    .string()
    .max(MAX_VERSION_LENGTH)
    .regex(/^\d+\.\d+\.\d+[-\w.]*$/);

export const usageEvent = z.strictObject({
    command: z.enum(USAGE_COMMANDS),
    version,
    node: version,
    bun: version.nullable(),
    os: z.enum(PLATFORMS),
    packageManager: z.enum(PACKAGE_MANAGERS).nullable(),
    ranBy: z.enum(['agent', 'ci', 'person']),
    durationMs: z.int().min(0).max(MAX_DURATION_MS),
    errorCodes: z.array(z.int().min(MIN_ERROR_CODE).max(MAX_ERROR_CODE)).max(MAX_CODES_PER_RUN),
    transport: z.enum(['gateway', 'http']).nullable(),
    runtime: z.enum(['server', 'edge']).nullable(),
    plugins: z.array(z.enum(FIRST_PARTY_PLUGINS)).max(Object.keys(FIRST_PARTY_PLUGINS).length),
    machineId: z.string().regex(UUID).nullable()
});

export type UsageEvent = z.infer<typeof usageEvent>;
