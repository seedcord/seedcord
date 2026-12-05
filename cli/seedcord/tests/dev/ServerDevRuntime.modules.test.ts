import { mkdir, mkdtempDisposable, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { stripVTControlCharacters } from 'node:util';

import { isSeedcordError, SeedcordErrorCode } from '@seedcord/errors';
import { assert, describe, expect, it, onTestFinished } from 'vite-plus/test';

import { realPath } from '#core/project/realPath';
import { linkPackages } from '#tests/edgeFolder';
import { GREETING, GREETING_PROBE, greetingPlugin } from '#tests/greetingPlugin';
import { vitePluginsOf } from '#tests/vitePluginsOf';
import { writePackage } from '#tests/writePackage';

import { devConfigFor } from './devConfigFor';
import { saveUntil } from './saveUntil';
import { serverRuntimeFor, startedServerRuntime } from './startedServerRuntime';

import type { ServerDevRuntime } from '#commands/dev/runtime/ServerDevRuntime';

// the entry loads ban.ts the way importFiles loads a command file
async function writeProject(dir: string): Promise<void> {
    await linkPackages(dir, ['envapt']);
    await mkdir(join(dir, 'src', 'commands'), { recursive: true });
    await writeFile(join(dir, 'package.json'), JSON.stringify({ name: 'dev-fixture', type: 'module' }));
    await writeFile(join(dir, 'seedcord.config.ts'), 'export default {};\n');
    await writeFile(join(dir, 'src', 'commands', 'ban.ts'), "export const marker = { version: 'before' };\n");
    await writeFile(
        join(dir, 'src', 'index.ts'),
        "export const ban = await import(new URL('./commands/ban.ts', import.meta.url).href);\n"
    );
}

interface Ban {
    marker: { version: string };
}

interface StartedBan extends AsyncDisposable {
    runtime: ServerDevRuntime;
    ban: string;
    entry: unknown;
}

async function startedRuntime(): Promise<StartedBan> {
    const temp = await mkdtempDisposable(join(tmpdir(), 'dev-modules-'));
    onTestFinished(() => temp.remove());
    const dir = realPath(temp.path);
    await writeProject(dir);

    await using stack = new AsyncDisposableStack();
    const runtime = stack.use(await startedServerRuntime(devConfigFor(dir, 'index.ts')));
    const { module } = await runtime.loadEntry();
    const owned = stack.move();

    return {
        runtime,
        ban: join(dir, 'src', 'commands', 'ban.ts'),
        entry: module,
        [Symbol.asyncDispose]: () => owned.disposeAsync()
    };
}

describe('dev runtime mode', () => {
    it('runs the bot in the mode the shell sets', async () => {
        const temp = await mkdtempDisposable(join(tmpdir(), 'dev-mode-'));
        onTestFinished(() => temp.remove());
        await writeProject(temp.path);
        await writeFile(join(temp.path, 'src', 'mode.ts'), 'export const mode = import.meta.env.MODE;\n');
        await using runtime = await startedServerRuntime(devConfigFor(temp.path, 'mode.ts', { viteMode: 'staging' }));
        const { module } = await runtime.loadEntry();

        expect(module).toMatchObject({ mode: 'staging' });
    }, 60_000);
});

const RUNS = Symbol.for('preload-runs');
const COUNT_RUNS = "const key = Symbol.for('preload-runs');\nglobalThis[key] = (globalThis[key] ?? 0) + 1;\n";

async function preloadProject(prefix: string): Promise<{ preload: string; startAndStop: () => Promise<void> }> {
    const temp = await mkdtempDisposable(join(tmpdir(), prefix));
    onTestFinished(() => temp.remove());
    onTestFinished(() => {
        Reflect.deleteProperty(globalThis, RUNS);
    });
    const dir = realPath(temp.path);
    await writeProject(dir);
    const preload = join(dir, 'src', 'preload.ts');
    const config = devConfigFor(dir, 'index.ts', { preload: [{ kind: 'file', specifier: realPath(preload) }] });

    const startAndStop = async (): Promise<void> => {
        const { runtime, context } = serverRuntimeFor(config);
        try {
            await runtime.start(context);
            await runtime.loadEntry();
        } finally {
            await runtime.stop();
        }
    };
    return { preload, startAndStop };
}

describe('dev runtime preload', () => {
    it('imports each preload entry in order before the bot', async () => {
        const temp = await mkdtempDisposable(join(tmpdir(), 'dev-preload-'));
        onTestFinished(() => temp.remove());
        onTestFinished(() => {
            Reflect.deleteProperty(globalThis, Symbol.for('preloaded'));
        });
        const dir = realPath(temp.path);
        await writeProject(dir);
        const record = (name: string): string =>
            `const key = Symbol.for('preloaded');\nglobalThis[key] = [...(globalThis[key] ?? []), '${name}'];\n`;
        await writeFile(join(dir, 'src', 'preload.ts'), record('file'));
        await writePackage(dir, 'preload-probe', {}, record('package'));
        await writeFile(
            join(dir, 'src', 'seen.ts'),
            "export const seen = [...(globalThis[Symbol.for('preloaded')] ?? [])];\n"
        );
        await using runtime = await startedServerRuntime(
            devConfigFor(dir, 'seen.ts', {
                preload: [
                    { kind: 'file', specifier: realPath(join(dir, 'src', 'preload.ts')) },
                    { kind: 'package', specifier: 'preload-probe' }
                ]
            })
        );
        const { module } = await runtime.loadEntry();

        expect(module).toMatchObject({ seen: ['file', 'package'] });
    }, 60_000);

    it('skips a preload file that already ran when the bot restarts in the same process, even once it is deleted', async () => {
        const { preload, startAndStop } = await preloadProject('dev-preload-once-');
        await writeFile(preload, COUNT_RUNS);

        await startAndStop();
        await rm(preload);
        await startAndStop();

        expect(Reflect.get(globalThis, RUNS)).toBe(1);
    }, 60_000);

    it('imports a preload file again on restart after its first import threw', async () => {
        const { preload, startAndStop } = await preloadProject('dev-preload-retry-');
        await writeFile(preload, "throw new Error('fixture: broken preload');\n");

        await expect(startAndStop()).rejects.toThrow('fixture: broken preload');
        await writeFile(preload, COUNT_RUNS);
        await startAndStop();

        expect(Reflect.get(globalThis, RUNS)).toBe(1);
    }, 60_000);
});

describe('dev runtime vitePlugins', () => {
    it("runs them on the bot's code", async () => {
        const temp = await mkdtempDisposable(join(tmpdir(), 'dev-vite-plugins-'));
        onTestFinished(() => temp.remove());
        await writeProject(temp.path);
        await writeFile(join(temp.path, 'src', 'greeting.ts'), GREETING_PROBE);
        const vitePlugins = vitePluginsOf(() => [greetingPlugin()]);
        await using runtime = await startedServerRuntime(devConfigFor(temp.path, 'greeting.ts', { vitePlugins }));
        const { module } = await runtime.loadEntry();

        expect(module).toMatchObject({ default: GREETING });
    }, 60_000);

    it('throws CoreVitePluginThrew for a plugin that throws while the dev server starts', async () => {
        const temp = await mkdtempDisposable(join(tmpdir(), 'dev-vite-plugins-'));
        onTestFinished(() => temp.remove());
        await writeProject(temp.path);
        const base = devConfigFor(temp.path, 'index.ts');
        const vitePlugins = vitePluginsOf(
            () => [
                {
                    name: 'breaks-on-start',
                    configureServer: () => {
                        throw new Error('bad option');
                    }
                }
            ],
            base.configFile
        );

        const caught: unknown = await startedServerRuntime({ ...base, vitePlugins }).catch((error: unknown) => error);

        assert(isSeedcordError(caught, 'SeedcordError', SeedcordErrorCode.CoreVitePluginThrew));
        expect(caught.message).toContain('breaks-on-start');
    }, 60_000);

    it.each(['load', 'transform'] as const)(
        'throws CoreVitePluginThrew with the file it was loading for a plugin that throws in %s',
        async (hook) => {
            const temp = await mkdtempDisposable(join(tmpdir(), 'dev-vite-plugins-'));
            onTestFinished(() => temp.remove());
            await writeProject(temp.path);
            await writeFile(join(temp.path, 'src', 'word.ts'), "export const word = 'ok';\n");
            await writeFile(join(temp.path, 'src', 'reexport.ts'), "export { word } from './word';\n");
            const throwOnWord = (id: string): undefined => {
                if (id.endsWith('/word.ts')) throw new Error('bad yaml on line 3');
                return undefined;
            };
            const base = devConfigFor(temp.path, 'reexport.ts');
            const vitePlugins = vitePluginsOf(
                () => [
                    hook === 'load'
                        ? { name: 'breaks-the-word', load: throwOnWord }
                        : { name: 'breaks-the-word', transform: (_code: string, id: string) => throwOnWord(id) }
                ],
                base.configFile
            );
            await using runtime = await startedServerRuntime({ ...base, vitePlugins });

            const caught: unknown = await runtime.loadEntry().catch((error: unknown) => error);

            assert(isSeedcordError(caught, 'SeedcordError', SeedcordErrorCode.CoreVitePluginThrew));
            const message = stripVTControlCharacters(caught.message);
            expect(message).toContain('breaks-the-word');
            expect(message).toContain(`its ${hook} hook`);
            expect(message).toContain('src/word.ts');
            expect(message).toContain('bad yaml on line 3');
        },
        60_000
    );
});

describe('dev runtime importModule', () => {
    it('returns the module the running bot already imported', async () => {
        await using started = await startedRuntime();

        const imported = await started.runtime.importModule<Ban>(started.ban);

        expect(imported.marker).toBe((started.entry as { ban: Ban }).ban.marker);
    }, 60_000);

    it('returns the new code of a command after it is saved', async () => {
        await using started = await startedRuntime();
        const { runtime, ban } = started;

        await saveUntil(ban, "export const marker = { version: 'after' };\n", async () => {
            const { marker } = await runtime.importModule<Ban>(ban);
            expect(marker.version).toBe('after');
        });
    }, 60_000);

    it('rejects an import once the bot stops', async () => {
        await using started = await startedRuntime();
        const { runtime, ban } = started;

        await runtime.stop();

        expect(() => runtime.importModule(ban)).toThrow(
            expect.objectContaining({ code: SeedcordErrorCode.CliDevRuntimeNotRunning })
        );
    }, 60_000);
});
