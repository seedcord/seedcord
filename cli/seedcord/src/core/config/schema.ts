import type { RealPath } from '#core/project/realPath';
import type { EdgeTarget, ServerTarget } from './detectTarget';
import type { VitePlugins } from './vitePlugins';
import type { TakenName, TemplateHelper } from '@seedcord/cli-templates/helper-names';
import type { Except } from 'type-fest';
import type { PluginOption } from 'vite';

/**
 * Build options every bot takes. An edge bot takes only these because `@cloudflare/vite-plugin`
 * writes its worker to `.cloudflare/output`.
 */
export interface SeedcordBaseBuildConfig {
    /**
     * The tsconfig that `seedcord build` type checks the project with.
     *
     * @defaultValue the `tsconfig.json` beside the config file
     */
    tsconfig?: string;
}

/**
 * Build options for a bot that runs on node or bun.
 */
export interface SeedcordBuildConfig extends SeedcordBaseBuildConfig {
    /**
     * Directory where build artifacts should be emitted.
     *
     * @defaultValue `./dist` relative to the config directory
     */
    outDir?: string;
    /**
     * The file that starts the bot, the one that calls `start()`. The build's `index.mjs` runs it.
     * Without it, `index.mjs` default exports the bot for your own node server to import and start.
     */
    start?: string;
}

/**
 * Type-checking options for `seedcord dev`, passed as the object form of
 * {@link SeedcordHmrConfig.typecheck}.
 */
interface SeedcordTypecheckConfig {
    /**
     * Which tsconfig `tsc --watch` runs against.
     *
     * @defaultValue the nearest `tsconfig.json`
     */
    tsconfig?: string;
}

/**
 * HMR configuration used by the Seedcord CLI.
 */
export interface SeedcordHmrConfig {
    /**
     * Glob patterns for files that should trigger a full restart when changed.
     */
    restart?: string[];

    /**
     * Whether a failed hot-reload rolls back to the last-good version of the file.
     *
     * @defaultValue `true`
     */
    rollback?: boolean;

    /**
     * Runs `tsc --watch` alongside the bot and reports type errors on the `tsc` channel.
     *
     * @defaultValue `false`
     */
    typecheck?: boolean | SeedcordTypecheckConfig;
}

/**
 * Handlebars helpers your templates can call, like `{{ shout name }}`. A helper named after one that
 * seedcord or Handlebars ships, or after a value seedcord fills in like `name`, is a compile error.
 */
export type SeedcordMakeHelpers = Record<string, TemplateHelper> & {
    [Name in TakenName]?: `templates already use ${Name}. Pick another name.`;
};

/**
 * Options for `seedcord make`.
 */
export interface SeedcordMakeConfig {
    /**
     * The folder that holds your templates. Each folder inside it is one template.
     *
     * @defaultValue `./templates` beside the config file
     */
    templates?: string;
    /**
     * Helpers your templates can call on top of the ones seedcord ships.
     */
    helpers?: SeedcordMakeHelpers;
}

/**
 * Options for the emojis that seedcord uploads to your application.
 */
interface SeedcordEmojisConfig {
    /**
     * The folder that holds your emoji images, subfolders included. `seedcord emojis push` uploads each
     * file under its file name, without the extension. Your code can then read `confirmation_check.png`
     * as `Emojis.ConfirmationCheck`.
     *
     * @defaultValue `./emojis` beside the config file
     */
    dir?: string;
}

/**
 * Options for the web pages that your bot serves.
 */
interface SeedcordClientConfig {
    /**
     * The folder that holds your pages. Each `index.html` in it is a page (for example, `uptime/index.html` is the
     * page at `/uptime/`). It has to be inside the config file's folder. It can't hold `root` because a
     * browser can load every file in this folder.
     *
     * @defaultValue `./client` beside the config file
     */
    dir?: string;
}

/**
 * Options for `seedcord dev`.
 */
export interface SeedcordDevConfig {
    /**
     * How `seedcord dev` exposes your bot to Discord. An http bot gets its interactions endpoint through
     * it. A bot with webhook event handlers on either transport also gets its webhook events URL.
     *
     * `true` opens a cloudflared quick tunnel and writes the interactions endpoint on every run
     * since the hostname changes each time. An https URL is one you already serve, through a named
     * cloudflared tunnel, a tailscale funnel, or any reverse proxy. The CLI checks that URL reaches
     * this process, writes the endpoint when the stored value differs, and leaves it in place.
     *
     * @defaultValue `true`
     */
    tunnel?: boolean | string;
    /**
     * The port `seedcord dev` serves the worker's interactions endpoint on. `0` picks a free port
     * on each run. A `tunnel` URL needs a fixed port.
     *
     * @defaultValue `3000`
     */
    port?: number;
    /**
     * Runs any always-on animations in `seedcord dev`.
     *
     * @defaultValue `true`
     */
    idleAnimation?: boolean;
    /**
     * Optional HMR configuration.
     */
    hmr?: SeedcordHmrConfig;
}

/**
 * The `seedcord.config.ts` of a bot that runs on Cloudflare Workers. For a bot on node or bun, use
 * {@link SeedcordServerConfig}. Its `build` also takes `outDir` and `start`.
 */
export interface SeedcordConfig {
    /**
     * Root directory used for resolving relative paths.
     *
     * @defaultValue the config directory
     */
    root?: string;
    /**
     * Path to the module whose default export is a configured `Seedcord` instance.
     */
    instance: string;
    /**
     * Folders whose non-code files `seedcord build` bundles for `readFiles` to read, like `['./locales']`.
     * Each one includes its subfolders and resolves against `root`. A folder can sit beside `root`, like `'../assets'`
     * with `root: './src'` as long as it is inside the folder that holds this config.
     *
     * @defaultValue `[]`
     */
    files?: string[];
    /**
     * Optional build configuration overrides.
     */
    build?: SeedcordBaseBuildConfig;
    /**
     * Options for `seedcord dev`.
     */
    dev?: SeedcordDevConfig;
    /**
     * A function that returns the Vite plugins to run on your bot's code in every `seedcord` command
     * that loads it, like `() => [yaml()]`. They change what an import loads, like turning a `.yaml`
     * file into an object. seedcord calls it once for each Vite server and build.
     */
    vitePlugins?: () => PluginOption[];
    /**
     * Options for `seedcord make`.
     */
    make?: SeedcordMakeConfig;
    /**
     * Options for the emojis that seedcord uploads to your application.
     */
    emojis?: SeedcordEmojisConfig;
    /**
     * Options for the web pages that your bot serves.
     */
    client?: SeedcordClientConfig;
    /**
     * Set it to `false` to stop the CLI sending anonymous usage data from this project. `SEEDCORD_TELEMETRY=1` in
     * someone's shell still turns it on for them.
     *
     * @defaultValue each person's own answer from `seedcord telemetry`
     */
    telemetry?: boolean;
}

/**
 * The `seedcord.config.ts` of a bot that runs on node or bun.
 */
export interface SeedcordServerConfig extends SeedcordConfig {
    /**
     * Files and packages that seedcord imports in order after it loads your env files and before `instance`,
     * like `['./instrument.ts', '@acme/tracing/register']`. seedcord imports an entry as a file under
     * `root` if it starts with `./` or `../` or is absolute. It imports any other entry as a package.
     *
     * Start an OpenTelemetry instrumentation here, or any other library that patches modules when they
     * load.
     *
     * @defaultValue `[]`
     */
    preload?: string[];
    /**
     * Optional build configuration overrides.
     */
    build?: SeedcordBuildConfig;
    /**
     * Options for `seedcord dev`. A bot on node or bun takes its port in
     * `new Seedcord({ server: { port } })`.
     */
    dev?: Except<SeedcordDevConfig, 'port'> & { port?: never };
}

export type ResolvedTunnel = { mode: 'off' } | { mode: 'quick' } | { mode: 'url'; url: string };

export type ResolvedEdgeTarget = EdgeTarget & { port: number };

export type PreloadEntry = { kind: 'file'; specifier: RealPath } | { kind: 'package'; specifier: string };

export type ResolvedServerTarget = ServerTarget & {
    start: RealPath | undefined;
    outDir: RealPath;
    preload: PreloadEntry[];
};

export type ResolvedTarget = ResolvedServerTarget | ResolvedEdgeTarget;

export type ResolvedTypecheck = { enabled: false } | { enabled: true; tsconfig?: RealPath };

export interface ResolvedSeedcordBuildConfig {
    tsconfig?: RealPath;
}

interface ResolvedSeedcordMakeConfig {
    templates: RealPath;
    helpers: SeedcordMakeHelpers;
}

export interface ResolvedSeedcordConfig {
    make: ResolvedSeedcordMakeConfig;
    emojis: { dir: RealPath };
    client: { dir: RealPath };
    root: RealPath;
    instance: RealPath;
    files: RealPath[];
    tunnel: ResolvedTunnel;
    idleAnimation: NonNullable<SeedcordDevConfig['idleAnimation']>;
    vitePlugins: VitePlugins;
    configFile: RealPath;
    target: ResolvedTarget;
    build: ResolvedSeedcordBuildConfig;
    typecheck: ResolvedTypecheck;
    viteMode: string;
    telemetry: boolean;
    // restart globs pass through unresolved
    hmr?: SeedcordHmrConfig | undefined;
}

/**
 * Supported configuration filenames discovered by the CLI.
 */
export const SEEDCORD_CONFIG_FILENAMES = ['seedcord.config.ts', 'seedcord.config.mts'] as const;

/**
 * Types the `seedcord.config.ts` of a bot that runs on node or bun.
 */
export function defineConfig(config: SeedcordServerConfig): SeedcordServerConfig {
    return config;
}
