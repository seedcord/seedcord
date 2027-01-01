import { fileURLToPath } from 'node:url';

import { BAKED_IDS_KEY, IDS_FROM_DISCORD } from '@seedcord/core/internal';
import { paint, SeedcordErrorCode } from '@seedcord/errors';
import { allOf, SeedcordError } from '@seedcord/errors/internal';
import { toPosixPath } from '@seedcord/utils/internal';
import { declaredEnv } from 'seedcord/internal';

import { TEST_ENV } from '#src/session/testApplication';
import { setupProblem } from '#src/setupProblem';

import type { TestProject } from 'seedcord/internal';
import type { ExtractStrict } from 'type-fest';
import type { Plugin, UserConfig } from 'vite';
// adds the test field to vite's config type
import type {} from 'vitest/config';

type EdgeTarget = ExtractStrict<TestProject['target'], { kind: 'edge' }>;

export interface Runtime {
    readonly plugins: readonly Plugin[];
    readonly config: UserConfig;
    // opens the module that loads the bot, and exports platformEnv
    readonly prelude: string;
    readonly setupFiles: readonly string[];
}

function entry(name: string): string {
    return fileURLToPath(new URL(`./${name}.index.mjs`, import.meta.url));
}

export function nodeRuntime(project: TestProject): Runtime {
    // node would give an external package its own copy of @seedcord/core
    const inline = ['envapt', ...project.inline.map(insideFolder)];
    return {
        plugins: [],
        config: {
            test: {
                server: { deps: { inline } },
                // discord.advance() can't skip a wait from node:timers/promises without this. workerd doesn't support it
                fakeTimers: { fakeNodeBuiltins: true }
            }
        },
        prelude: 'export const platformEnv = process.env;',
        setupFiles: [entry('setup'), entry('nodeSetup')]
    };
}

// gen-esm-wrapper writes these files for discord-api-types and other packages. each one reexports a CommonJS file.
// vitest runs that file itself on Workers, where its default export can miss some of its named ones
const IMPORT_CJS = [
    'import * as all from $1;',
    "const isWhole = Object.keys(all).every((name) => name === 'default' || name in Object(all.default));",
    'const mod = isWhole ? all.default : all;'
].join(' ');
const esmWrappers: Plugin = {
    name: 'seedcord:testing-esm-wrappers',
    transform: {
        filter: { id: /\.mjs/, code: /^import mod from ["']\..+["'];\s+export default mod;/ },
        handler: (code) => ({ code: code.replace(/import mod from (.+?);/, IMPORT_CJS), map: null })
    }
};

export async function edgeRuntime(target: EdgeTarget, testEnv: NodeJS.Dict<string>): Promise<Runtime> {
    const { cloudflareTest } = await import('@cloudflare/vitest-plugin').catch((error: unknown) => {
        const why = `${paint.bold('@seedcord/testing')} runs an edge bot in Cloudflare's own runtime.`;
        throw new SeedcordError(
            SeedcordErrorCode.CliDependencyMissing,
            [['@cloudflare/vitest-plugin'], target.viteRoot, why],
            { cause: error }
        );
    });
    await requireDeclared(target.cloudflareConfig, Object.keys(testEnv));
    const worker = cloudflareTest({
        config: target.cloudflareConfig,
        // a remote binding would let a test change real data
        remoteBindings: false,
        miniflare: { bindings: { ...testEnv, ...TEST_ENV } }
    });
    return {
        plugins: [worker, esmWrappers],
        config: {},
        prelude: [
            "export { env as platformEnv } from 'cloudflare:workers';",
            `globalThis[Symbol.for('${BAKED_IDS_KEY}')] = '${IDS_FROM_DISCORD}';`
        ].join('\n'),
        setupFiles: [entry('setup')]
    };
}

// a deployed worker only gets the variables that its config declares
async function requireDeclared(cloudflareConfig: string, names: readonly string[]): Promise<void> {
    // without this, tests of a gateway bot can't start on Bun because vitest loads the edge bot's config too and declaredEnv() throws there
    if (names.length === 0) return;
    const declared = await declaredEnv(cloudflareConfig, 'test');
    const undeclared = names.filter((name) => !declared.includes(name));
    const [first] = undeclared;
    if (first === undefined) return;
    throw setupProblem(
        `Your deployed worker won't get ${allOf.format(undeclared.map((name) => paint.bold(name)))} from ${paint.path('.env.test')} because ${paint.path(cloudflareConfig)} doesn't declare it. Add ${paint.bold(`${first}: bindings.secret()`)} to the worker's ${paint.bold('env')} there. If your bot doesn't read it, delete it from ${paint.path('.env.test')}.`
    );
}

// vitest tests this on a module's path and on its file url. both have forward slashes on Windows too
function insideFolder(folder: string): RegExp {
    return new RegExp(RegExp.escape(`${toPosixPath(folder)}/`));
}
