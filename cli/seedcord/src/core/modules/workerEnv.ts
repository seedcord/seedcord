import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { parseEnv } from 'node:util';

import { bindEnv } from '@seedcord/core/internal';
import { SeedcordErrorCode, paint } from '@seedcord/errors';
import { SeedcordError, SeedcordTypeError } from '@seedcord/errors/internal';
import { asError } from '@seedcord/utils/internal';
import { Envapter, merge, PortableSource } from 'envapt';
import { loadEnv } from 'vite';

import {
    CLOUDFLARE_PLUGIN,
    cloudflarePluginMissing,
    importFromCloudflarePlugin,
    isPackageMissing
} from './cloudflarePlugin';
import { viteEnvFiles } from './viteEnvFiles';

import type { ImportFromCloudflarePlugin } from './cloudflarePlugin';
import type * as CloudflareConfig from '@cloudflare/config';
import type { ParsedWorkerConfig } from '@cloudflare/config';

type LocalVars = Record<string, string | undefined>;

const CONFIG_LOADER = "Cloudflare's config loader";

// @cloudflare/config loads cloudflare.config.ts through node's module.registerHooks and throws on bun.
// delete this once bun ships registerHooks and cloudflare stops throwing on it
function assertNotBun(): void {
    if ('Bun' in globalThis) throw new SeedcordError(SeedcordErrorCode.CliEdgeOnBun);
}

function unreadable(cloudflareConfig: string, problem: string, cause?: unknown): SeedcordError {
    return new SeedcordError(SeedcordErrorCode.CliConfigFileUnreadable, [CONFIG_LOADER, cloudflareConfig, problem], {
        cause
    });
}

async function loadWorker(
    cloudflareConfig: string,
    mode: string,
    importDependency: ImportFromCloudflarePlugin
): Promise<ParsedWorkerConfig> {
    assertNotBun();
    // a gateway or node http bot never loads it
    const { loadAndParseConfig } = await importDependency<typeof CloudflareConfig>('@cloudflare/config').catch(
        (error: unknown) => {
            if (!isPackageMissing(error, CLOUDFLARE_PLUGIN)) throw error;
            throw cloudflarePluginMissing(dirname(cloudflareConfig), error);
        }
    );
    // the plugin passes its own isPreviewBuild() here. it doesn't export that function
    const { config } = await loadAndParseConfig(cloudflareConfig, { isPreview: false, mode }).catch(
        (error: unknown) => {
            if (!isPackageMissing(error, 'cf')) throw unreadable(cloudflareConfig, asError(error).message, error);
            const why = `${paint.path('cloudflare.config.ts')} imports ${paint.bold('cf/config')}.`;
            throw new SeedcordError(SeedcordErrorCode.CliDependencyMissing, [['cf'], dirname(cloudflareConfig), why], {
                cause: error
            });
        }
    );

    const { worker } = config;
    if (worker === undefined) throw new SeedcordError(SeedcordErrorCode.CliEdgeNoWorker, [cloudflareConfig]);
    if (worker.entrypoint !== undefined) {
        const why = `seedcord builds the worker's entry from ${paint.bold('instance')} in your seedcord config.`;
        throw new SeedcordTypeError(SeedcordErrorCode.CliConfigFieldUnused, ['entrypoint', cloudflareConfig, why]);
    }
    return worker;
}

export async function declaredEnv(cloudflareConfig: string, mode: string): Promise<string[]> {
    const { env = {} } = await loadWorker(cloudflareConfig, mode, importFromCloudflarePlugin);
    return Object.keys(env);
}

// the env the cloudflare plugin gives the worker, rebuilt for the copy of the bot that node loads
export class WorkerEnv {
    public readonly files: readonly string[];
    private readonly envDir: string;
    // the plugin takes the first one that exists over the .env files and the shell
    private readonly devVarsFiles: readonly string[];

    private constructor(
        private readonly worker: ParsedWorkerConfig,
        cloudflareConfig: string,
        private readonly mode: string
    ) {
        this.envDir = dirname(cloudflareConfig);
        this.devVarsFiles = [`.dev.vars.${mode}`, '.dev.vars'];
        this.files = [...this.devVarsFiles, ...viteEnvFiles(mode)];
    }

    public static async load(
        cloudflareConfig: string,
        mode: string,
        importDependency: ImportFromCloudflarePlugin = importFromCloudflarePlugin
    ): Promise<WorkerEnv> {
        return new WorkerEnv(await loadWorker(cloudflareConfig, mode, importDependency), cloudflareConfig, mode);
    }

    public bindToCli(stack: AsyncDisposableStack): void {
        stack.use(bindEnv(Envapter, merge(Envapter.source, new PortableSource(this.values())), this.envDir));
    }

    // the plugin's resolveLocalBindings uses the same rules. kv, d1 and the other resources don't have a node stand-in
    public values(): Record<string, unknown> {
        const local = this.localVars();
        const values: Record<string, unknown> = {};
        for (const [name, binding] of Object.entries(this.worker.env ?? {})) {
            const secret = local[name];
            if (binding.type === 'text' || binding.type === 'json') values[name] = binding.value;
            else if (binding.type === 'secret' && secret !== undefined) values[name] = secret;
        }
        return values;
    }

    private localVars(): LocalVars {
        const devVars = this.devVarsFiles.map((name) => join(this.envDir, name)).find((path) => existsSync(path));
        if (devVars !== undefined) return parseEnv(readFileSync(devVars, 'utf8'));
        // an empty prefix makes loadEnv return process.env too
        return loadEnv(this.mode, this.envDir, '');
    }
}
