import { dirname, isAbsolute, resolve } from 'node:path';

import { DEFAULT_SERVER_PORT } from '@seedcord/core/internal';
import { SeedcordErrorCode } from '@seedcord/errors';
import { SeedcordTypeError } from '@seedcord/errors/internal';
import { CLIENT_FOLDER, isInside, setCliFiles } from '@seedcord/utils/internal';

import { Project } from '#core/project/Project';
import { ProjectFiles } from '#core/project/ProjectFiles';
import { realPath } from '#core/project/realPath';
import { CliUsage, projectFacts } from '#core/usage/CliUsage';
import { resolveDefaultExport } from '#utils/resolveDefaultExport';

import { assertNoHashPaths } from './assertNoHashPaths';
import { assertPathsBundled } from './assertPathsBundled';
import { assertTargetMatchesTsconfig } from './assertTargetMatchesTsconfig';
import { ConfigValidator, isEdgeConfig } from './ConfigValidator';
import { detectTarget } from './detectTarget';
import { LoadedConfig } from './LoadedConfig';
import { locateConfig } from './locateConfig';
import { rethrowVitePluginError, VitePlugins } from './vitePlugins';

import type { ModuleLoader, OpenModules } from '#core/modules/ModuleLoader';
import type { RealPath } from '#core/project/realPath';
import type { DefaultMode, ShellMode } from '#src/core/ShellMode';
import type { CheckedConfig } from './ConfigValidator';
import type { BuildTarget } from './detectTarget';
import type {
    PreloadEntry,
    ResolvedSeedcordBuildConfig,
    ResolvedSeedcordConfig,
    ResolvedTarget,
    ResolvedTunnel,
    ResolvedTypecheck,
    SeedcordBuildConfig,
    SeedcordHmrConfig
} from './schema';
import type { SeedcordErrorArguments } from '@seedcord/errors/internal';
import type { Promisable } from 'type-fest';

// runs before any plugin in vitePlugins starts
export type ProjectCheck = (project: Project) => Promisable<void>;

function resolveTunnel(value: boolean | string | undefined): ResolvedTunnel {
    if (value === false) return { mode: 'off' };
    if (typeof value === 'string') return { mode: 'url', url: value };
    return { mode: 'quick' };
}

function resolveTypecheck(value: SeedcordHmrConfig['typecheck'], root: string): ResolvedTypecheck {
    if (value === undefined || value === false) return { enabled: false };
    if (value === true || value.tsconfig === undefined) return { enabled: true };

    return { enabled: true, tsconfig: realPathUnder(root, value.tsconfig) };
}

function realPathUnder(base: string, path: string): RealPath {
    return realPath(resolve(base, path));
}

function preloadEntry(root: string, entry: string): PreloadEntry {
    return entry.startsWith('.') || isAbsolute(entry)
        ? { kind: 'file', specifier: realPathUnder(root, entry) }
        : { kind: 'package', specifier: entry };
}

type ClientDirProblem = SeedcordErrorArguments<SeedcordErrorCode.CliClientDirUnusable>[1];

function clientDirProblem(configDir: string, root: string, folder: string): ClientDirProblem | undefined {
    if (folder === configDir) return 'configFolder';
    if (!isInside(configDir, folder)) return 'outside';
    return isInside(folder, root) ? 'holdsRoot' : undefined;
}

function clientDirUnder(configDir: string, root: string, dir = CLIENT_FOLDER): RealPath {
    const folder = realPathUnder(configDir, dir);
    const problem = clientDirProblem(configDir, root, folder);
    if (problem) throw new SeedcordTypeError(SeedcordErrorCode.CliClientDirUnusable, [folder, problem]);
    return folder;
}

export class ProjectLoader {
    constructor(
        private readonly openModules: OpenModules,
        private readonly shell: ShellMode,
        private readonly defaultMode: DefaultMode = 'development'
    ) {}

    public async readConfig(projectDir = process.cwd(), check?: ProjectCheck): Promise<LoadedConfig> {
        const configPath = realPath(locateConfig(projectDir));
        const configDir = realPath(dirname(configPath));
        const mode = this.shell.applyMode(this.defaultMode, configDir);
        const target = detectTarget(configDir);
        await using stack = new AsyncDisposableStack();
        const configModules = stack.use(await this.openModules(configDir, target, mode, 'config'));
        const config = await this.resolveConfig(configModules, configPath, target, mode);
        const project = new Project(config, new ProjectFiles(config), configModules);
        assertPathsBundled(project);
        await check?.(project);
        await assertNoHashPaths(project);
        await assertTargetMatchesTsconfig(project);
        // the setting applies only after every check passes. For a failed check, `seedcord telemetry` prints a warning about the ignored config
        CliUsage.describeProject(projectFacts(configDir, target), config.telemetry);
        const loaded = new LoadedConfig(config, project.files);
        return loaded.hasVitePlugins ? new LoadedConfig(config, project.files, stack.move()) : loaded;
    }

    // starts the config's vite plugins. on an edge bot it also runs cloudflare.config.ts
    public async openProject(loaded: LoadedConfig): Promise<Project> {
        await using stack = new AsyncDisposableStack();
        stack.use(loaded);
        const { config, files } = loaded;
        stack.use(setCliFiles(files.layout.toJSON()));
        const botModules = await this.openModules(
            dirname(config.configFile),
            config.target,
            config.viteMode,
            config
        ).catch(rethrowVitePluginError);
        return new Project(config, files, botModules, stack.move());
    }

    private async resolveConfig(
        modules: ModuleLoader,
        configPath: RealPath,
        target: BuildTarget,
        mode: string
    ): Promise<ResolvedSeedcordConfig> {
        const loadedModule = await modules.importModule(configPath);
        const raw: unknown = await Promise.resolve(resolveDefaultExport(loadedModule));
        const checked = new ConfigValidator(target).validate(raw);
        const { config } = checked;
        const { tunnel, idleAnimation = true, hmr } = config.dev ?? {};

        const configDir = dirname(configPath);
        const root = realPathUnder(configDir, config.root ?? '.');
        const instance = realPathUnder(root, config.instance);
        const build = this.resolveBuildOptions(configDir, config.build);
        const typecheck = resolveTypecheck(hmr?.typecheck, root);

        return {
            instance,
            root,
            files: (config.files ?? []).map((folder) => realPathUnder(root, folder)),
            configFile: configPath,
            target: this.resolveTarget(root, configDir, checked),
            build,
            typecheck,
            idleAnimation,
            viteMode: mode,
            telemetry: config.telemetry ?? true,
            tunnel: resolveTunnel(tunnel),
            hmr,
            vitePlugins: new VitePlugins(config.vitePlugins, configPath),
            make: {
                templates: realPathUnder(configDir, config.make?.templates ?? 'templates'),
                helpers: config.make?.helpers ?? {}
            },
            emojis: { dir: realPathUnder(configDir, config.emojis?.dir ?? 'emojis') },
            client: { dir: clientDirUnder(configDir, root, config.client?.dir) }
        } satisfies ResolvedSeedcordConfig;
    }

    private resolveTarget(root: string, configDir: string, checked: CheckedConfig): ResolvedTarget {
        if (isEdgeConfig(checked)) return { ...checked.target, port: checked.config.dev?.port ?? DEFAULT_SERVER_PORT };

        const {
            target,
            config: { build, preload = [] }
        } = checked;
        return {
            ...target,
            start: build?.start === undefined ? undefined : realPathUnder(root, build.start),
            outDir: realPathUnder(configDir, build?.outDir ?? 'dist'),
            preload: preload.map((entry) => preloadEntry(root, entry))
        };
    }

    private resolveBuildOptions(
        configDir: string,
        build: SeedcordBuildConfig | undefined
    ): ResolvedSeedcordBuildConfig {
        return build?.tsconfig ? { tsconfig: realPathUnder(configDir, build.tsconfig) } : {};
    }
}
