import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { parseEnv } from 'node:util';

import { toPosixPath } from '@seedcord/utils/internal';
import { readTestProject } from 'seedcord/internal';

import { currentBotSource, loadSource, PROJECT_MODULE } from './botModules';
import { edgeRuntime, nodeRuntime } from './runtimes';

import type { PrivilegedIntent } from '#src/session/BotProject';
import type { Runtime } from './runtimes';
import type { Plugin } from 'vite';

const RESOLVED_MODULE = `\0${PROJECT_MODULE}`;
const TEST_ENV_FILE = '.env.test';
// vitest's default of 5 seconds is too short on a slow machine because the first test in a file also loads the bot
const TEST_TIMEOUT_MS = 15_000;

export interface SeedcordTestOptions {
    /** The folder with the bot's `seedcord.config.ts`. The folder you run Vitest in by default. */
    readonly root?: string;
    /** Prints the bot's logs. They're off by default because a failed test already lists the bot's errors. */
    readonly logs?: boolean;
    /**
     * The privileged intents that you turned on for an `@seedcord/http` bot in the Developer Portal. Without
     * `MessageContent`, Discord empties other people's messages when your bot fetches them. Without `GuildMembers`,
     * your bot can't list a server's members.
     *
     * A gateway bot doesn't need this because its client options already have its intents.
     */
    readonly privilegedIntents?: readonly PrivilegedIntent[];
}

/**
 * Loads your bot in Vitest. `test` from `@seedcord/testing` then gives each test a running bot.
 *
 * The bot gets a fake token. Put any other variable that it needs in `.env.test`. Tests don't read `.env`.
 *
 * Each test has 15 seconds to finish. You can change that with Vitest's `testTimeout`.
 *
 * @example
 * ```ts
 * // vitest.config.ts
 * import { seedcord } from '@seedcord/testing/vitest';
 * import { defineConfig } from 'vitest/config';
 *
 * export default defineConfig({ plugins: [seedcord()] });
 * ```
 *
 * @throws A {@link SeedcordError} if the folder doesn't have a `seedcord.config.ts`.
 * @throws A {@link SeedcordError} if an edge bot doesn't have `@cloudflare/vitest-plugin` installed.
 */
export async function seedcord({ root = '.', logs = false, privilegedIntents = [] }: SeedcordTestOptions = {}): Promise<
    Plugin[]
> {
    const projectDir = path.resolve(root);
    const project = await readTestProject(projectDir);
    const testEnv = readTestEnv(projectDir);
    const { target } = project;
    // vite's ids have forward slashes on Windows too
    const botFile = toPosixPath(project.instance);
    const runtime = target.kind === 'edge' ? await edgeRuntime(target, testEnv) : nodeRuntime(project);

    return [
        ...project.vitePlugins,
        ...runtime.plugins,
        loadBot(runtime, (viteRoot) => [
            runtime.prelude,
            project.filesSource(viteRoot),
            `export const testEnv = ${JSON.stringify(testEnv)};`,
            `export const logs = ${String(logs)};`,
            `export const privilegedIntents = ${JSON.stringify(privilegedIntents)};`,
            loadSource(botFile)
        ]),
        importCurrentBot(botFile)
    ];
}

function importCurrentBot(botFile: string): Plugin {
    return {
        name: 'seedcord:testing-instance',
        // the id has ?bot= when load() asks for a new bot
        load: (id) => (id === botFile ? currentBotSource(botFile) : undefined)
    };
}

function loadBot({ config, setupFiles }: Runtime, source: (viteRoot: string) => string[]): Plugin {
    let viteRoot = '';
    return {
        name: 'seedcord:testing',
        config: (user) => {
            const usersFiles = [user.test?.setupFiles ?? []].flat();
            // take these out because vite would put them before the kit's files
            if (user.test) delete user.test.setupFiles;
            return {
                ...config,
                // otherwise vitest and cloudflare's plugin would load the bot's real .env into the tests
                envDir: false,
                // seedcord dev and seedcord build resolve these too
                resolve: { tsconfigPaths: true },
                test: {
                    ...config.test,
                    testTimeout: user.test?.testTimeout ?? TEST_TIMEOUT_MS,
                    // the user's files can import something that copies setTimeout when it loads
                    setupFiles: [...setupFiles, ...usersFiles],
                    sequence: { setupFiles: 'list' }
                }
            };
        },
        configResolved: ({ root }) => {
            viteRoot = root;
        },
        resolveId: (id) => (id === PROJECT_MODULE ? RESOLVED_MODULE : undefined),
        load: (id) => (id === RESOLVED_MODULE ? source(viteRoot).join('\n') : undefined)
    };
}

function readTestEnv(projectDir: string): NodeJS.Dict<string> {
    const file = path.join(projectDir, TEST_ENV_FILE);
    return existsSync(file) ? parseEnv(readFileSync(file, 'utf8')) : {};
}
