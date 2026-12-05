import { SeedcordErrorCode } from '@seedcord/errors';
import { SeedcordError } from '@seedcord/errors/internal';
import { LoggerChannelRegistry } from '@seedcord/logger';
import { setDevFiles } from '@seedcord/utils/internal';

import { rethrowVitePluginError } from '#core/config/vitePlugins';
import { instanceModule } from '#core/modules/importInstance';
import { openViteServer } from '#core/modules/openViteServer';
import { mergeViteConfig } from '#core/modules/userCodeConfig';

import { DevPageServer } from './DevPageServer';
import { HmrPlugin } from './HmrPlugin';
import { RestartFiles } from './RestartFiles';

import type { ResolvedTarget } from '#core/config/schema';
import type { EvaluatedModule, ModuleLoader } from '#core/modules/ModuleLoader';
import type { DevRuntime, DevRuntimeConfig, DevRuntimeContext, DevRuntimeLoadResult } from './DevRuntime';
import type { DevEvent } from './events';
import type { SeedcordInstance } from '@seedcord/types/internal';
import type { Server } from 'node:http';
import type { InlineConfig, PluginOption, ViteDevServer } from 'vite';

export interface StartedRuntime {
    readonly context: DevRuntimeContext;
    readonly modules: ModuleLoader;
    readonly hmr: HmrPlugin;
    readonly pageServer: DevPageServer;
    readonly resources: AsyncDisposableStack;
}

export abstract class BaseDevRuntime<TTarget extends ResolvedTarget, TStarted extends StartedRuntime = StartedRuntime>
    implements DevRuntime, AsyncDisposable
{
    private starting?: Promise<TStarted>;
    private started?: TStarted | undefined;
    private stopping?: Promise<void>;

    public constructor(protected readonly config: DevRuntimeConfig<TTarget>) {}

    public abstract startBot(instance: SeedcordInstance): Promise<string | undefined>;
    // open() puts every resource it creates on `resources`
    protected abstract open(context: DevRuntimeContext, resources: AsyncDisposableStack): Promise<TStarted>;
    protected abstract stopInstance(): Promise<void>;

    public async start(context: DevRuntimeContext): Promise<void> {
        this.starting = this.openWithCleanup(context);
        const started = await this.starting;
        if (!this.stopping) this.started = started;
    }

    private async openWithCleanup(context: DevRuntimeContext): Promise<TStarted> {
        const resources = new AsyncDisposableStack();
        try {
            // a bot's logger config stops applying with its session
            resources.defer(() => LoggerChannelRegistry.instance.configure({}));
            resources.use(setDevFiles(context.files.layout.toJSON()));
            return await this.open(context, resources);
        } catch (error: unknown) {
            await resources.disposeAsync();
            throw error;
        }
    }

    public importModule<TModule = unknown>(path: string): Promise<TModule> {
        return this.require('importModule').modules.importModule<TModule>(path);
    }

    public importPackage(specifier: string): Promise<Record<string, unknown>> {
        return this.require('importPackage').modules.importPackage(specifier);
    }

    public evaluated(): readonly EvaluatedModule[] {
        return this.require('evaluated').modules.evaluated();
    }

    public async loadEntry(): Promise<DevRuntimeLoadResult> {
        const { modules } = this.require('loadEntry');
        return { module: await instanceModule(modules, this.config.instance) };
    }

    public refreshCommands(shouldRefresh: boolean): void {
        this.require('refreshCommands').hmr.sendRefreshCommands(shouldRefresh);
    }

    public stop(): Promise<void> {
        this.stopping ??= this.close();
        return this.stopping;
    }

    public [Symbol.asyncDispose](): Promise<void> {
        return this.stop();
    }

    private async close(): Promise<void> {
        this.started = undefined;
        // a start that failed has already closed what it opened and threw to its own caller
        const started = await this.starting?.catch(() => undefined);
        try {
            await this.stopInstance();
        } finally {
            await started?.resources.disposeAsync();
        }
    }

    protected require(method: keyof DevRuntime): TStarted {
        if (!this.started) throw new SeedcordError(SeedcordErrorCode.CliDevRuntimeNotRunning, [method]);
        return this.started;
    }

    protected openHmr(
        context: DevRuntimeContext,
        resources: AsyncDisposableStack,
        targetRestartFiles: readonly string[] = []
    ): HmrPlugin {
        const restartFiles = new RestartFiles(this.config, context.files.layout, targetRestartFiles);
        restartFiles.addPatterns(context.files.client.restartPatterns());
        const hmr = new HmrPlugin(this.config, context.state, restartFiles, context.files.layout, context.watchedSince);
        hmr.on('event', (event) => this.emit(context, event));
        // a restart builds a new runtime in the same process
        resources.defer(() => hmr.close());
        return hmr;
    }

    protected openPageServer(
        { files }: DevRuntimeContext,
        resources: AsyncDisposableStack,
        base: (sockets: Server) => InlineConfig,
        plugins: PluginOption[]
    ): Promise<DevPageServer> {
        const open = (sockets: Server): Promise<ViteDevServer> =>
            openViteServer(resources, mergeViteConfig(base(sockets), { mode: this.config.viteMode, plugins }));

        return DevPageServer.open(open, files.client).catch(rethrowVitePluginError);
    }

    protected emit({ onEvent }: DevRuntimeContext, event: DevEvent): void {
        onEvent?.(event);
    }
}
