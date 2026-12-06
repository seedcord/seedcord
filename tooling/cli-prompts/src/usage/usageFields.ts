import type { AgentName } from 'package-manager-detector';

// the CLIs import these. keeping zod out of this file keeps it out of their bundles

export const USAGE_COMMANDS = {
    ask: 'ask',
    build: 'build',
    codegen: 'codegen',
    commands: 'commands',
    create: 'create',
    dev: 'dev',
    emojis: 'emojis',
    make: 'make',
    telemetry: 'telemetry'
} as const;

export type UsageCommand = keyof typeof USAGE_COMMANDS;

// tests/usage/usageFields.test.ts checks this against the folders in plugins/
export const FIRST_PARTY_PLUGINS = {
    i18n: 'i18n',
    kysely: 'kysely',
    'linked-roles': 'linked-roles',
    mongoose: 'mongoose',
    oauth: 'oauth',
    otel: 'otel',
    tasks: 'tasks'
} as const;

type FirstPartyPlugin = keyof typeof FIRST_PARTY_PLUGINS;

export const PACKAGE_MANAGERS = {
    npm: 'npm',
    pnpm: 'pnpm',
    yarn: 'yarn',
    bun: 'bun',
    deno: 'deno',
    nub: 'nub',
    aube: 'aube',
    upm: 'upm'
} as const satisfies { [Name in AgentName]: Name };

export const PLATFORMS = {
    aix: 'aix',
    android: 'android',
    cygwin: 'cygwin',
    darwin: 'darwin',
    freebsd: 'freebsd',
    haiku: 'haiku',
    linux: 'linux',
    netbsd: 'netbsd',
    openbsd: 'openbsd',
    sunos: 'sunos',
    win32: 'win32'
} as const satisfies { [Platform in NodeJS.Platform]: Platform };

// the shape crypto.randomUUID() returns. the CLI checks a saved id with it and the Worker checks every event
export const UUID = /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i;

export const MAX_CODES_PER_RUN = 20;
export const MAX_DURATION_MS = 24 * 60 * 60 * 1000;

export function isFirstPartyPlugin(name: string): name is FirstPartyPlugin {
    return Object.hasOwn(FIRST_PARTY_PLUGINS, name);
}
