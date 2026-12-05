import { mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { afterAll, describe, expect, it, vi } from 'vite-plus/test';

import { realPath } from '#core/project/realPath';
import { scratchPath } from '#tests/scratchPath';
import { writeFiles } from '#tests/tempProject';

import { devConfigFor } from './devConfigFor';
import { saveUntil } from './saveUntil';
import { startedServerRuntime } from './startedServerRuntime';

import type { DevEvent } from '#commands/dev/runtime/events';
import type { ServerDevRuntime } from '#commands/dev/runtime/ServerDevRuntime';

const SCRATCH_ROOT = scratchPath('hmr-fixture');

// imports by file url, the same way FolderExports loads a changed file
const ENTRY = 'export async function read(url: string): Promise<string> { return (await import(url)).value; }\n';

interface StartedRun {
    runtime: ServerDevRuntime;
    events: DevEvent[];
}

function updatesFor(received: [string, unknown][], file: string): unknown[] {
    return received.flatMap(([event, save]) =>
        event === 'seedcord:hmr' && Reflect.get(new Object(save), 'file') === file ? [save] : []
    );
}

describe('dev runtime hot reload', () => {
    afterAll(() => rm(SCRATCH_ROOT, { recursive: true, force: true }));

    it('imports the new code of a handler after it is saved', async () => {
        await mkdir(SCRATCH_ROOT, { recursive: true });
        const dir = await mkdtemp(join(SCRATCH_ROOT, 'dev-'));
        const handler = join(dir, 'src', 'handler.ts');
        await mkdir(join(dir, 'src'), { recursive: true });
        await writeFile(join(dir, 'package.json'), JSON.stringify({ name: 'hmr-fixture', type: 'module' }));
        await writeFile(join(dir, 'seedcord.config.ts'), 'export default {};\n');
        await writeFile(join(dir, 'src', 'index.ts'), ENTRY);
        await writeFile(handler, "export const value = 'before';\n");

        const runtime = await startedServerRuntime(devConfigFor(dir, 'index.ts'));

        const { module } = await runtime.loadEntry();
        // justified: ENTRY above declares read
        const { read } = module as { read: (url: string) => Promise<string> };
        const url = pathToFileURL(handler).href;
        expect(await read(url)).toBe('before');

        await saveUntil(handler, "export const value = 'after';\n", async () => expect(await read(url)).toBe('after'));
    }, 60_000);

    it('imports the new code of a helper when its handler is imported again', async () => {
        await mkdir(SCRATCH_ROOT, { recursive: true });
        const dir = await mkdtemp(join(SCRATCH_ROOT, 'dev-'));
        const handler = join(dir, 'src', 'handler.ts');
        const helper = join(dir, 'src', 'helper.ts');
        await mkdir(join(dir, 'src'), { recursive: true });
        await writeFile(join(dir, 'package.json'), JSON.stringify({ name: 'hmr-fixture', type: 'module' }));
        await writeFile(join(dir, 'seedcord.config.ts'), 'export default {};\n');
        await writeFile(join(dir, 'src', 'index.ts'), ENTRY);
        await writeFile(handler, "export { value } from './helper';\n");
        await writeFile(helper, "export const value = 'before';\n");

        const runtime = await startedServerRuntime(devConfigFor(dir, 'index.ts'));

        const { module } = await runtime.loadEntry();
        // justified: ENTRY above declares read
        const { read } = module as { read: (url: string) => Promise<string> };
        const url = pathToFileURL(handler).href;
        expect(await read(url)).toBe('before');

        await saveUntil(helper, "export const value = 'after';\n", async () => expect(await read(url)).toBe('after'));
    }, 60_000);

    async function startedProject(
        files: Record<string, string>,
        restart: string[] = [],
        preload: string[] = []
    ): Promise<StartedRun & { src: string; restart: () => Promise<StartedRun> }> {
        await mkdir(SCRATCH_ROOT, { recursive: true });
        const dir = await mkdtemp(join(SCRATCH_ROOT, 'dev-'));
        const src = join(dir, 'src');
        await mkdir(join(src, 'schema'), { recursive: true });
        await writeFile(join(dir, 'package.json'), JSON.stringify({ name: 'hmr-fixture', type: 'module' }));
        await writeFile(join(dir, 'seedcord.config.ts'), 'export default {};\n');
        await writeFiles(src, files);

        const config = devConfigFor(dir, 'index.ts', {
            hmr: { restart, rollback: true },
            preload: preload.map((file) => ({ kind: 'file', specifier: realPath(join(src, file)) }))
        });
        const start = async (): Promise<StartedRun> => {
            const events: DevEvent[] = [];
            const runtime = await startedServerRuntime(config, { onEvent: (event) => events.push(event) });
            return { runtime, events };
        };
        return { src, ...(await start()), restart: start };
    }

    async function saveUntilRestartRequired(file: string, text: string, events: DevEvent[]): Promise<void> {
        await saveUntil(file, text, () => expect(events).toContainEqual({ type: 'change-needs', needs: 'restart' }));
    }

    describe('preload code', () => {
        it('asks you to quit when you save it, both before a restart and after one', async () => {
            const first = await startedProject(
                {
                    'index.ts': 'export const ready = true;\n',
                    'preload.ts': "import './otel';\n",
                    'otel.ts': 'export {};\n'
                },
                [],
                ['preload.ts']
            );
            await first.runtime.loadEntry();
            await saveUntil(join(first.src, 'preload.ts'), "import './otel';\nexport const changed = true;\n", () =>
                expect(first.events).toContainEqual({ type: 'change-needs', needs: 'quit' })
            );
            await first.runtime.stop();
            const { runtime, events } = await first.restart();
            await runtime.loadEntry();

            await saveUntil(join(first.src, 'otel.ts'), 'export const changed = true;\n', () =>
                expect(events).toContainEqual({ type: 'change-needs', needs: 'quit' })
            );
        }, 60_000);

        it('asks you to quit for a preload that ran when the next preload threw', async () => {
            const first = await startedProject(
                {
                    'index.ts': 'export const ready = true;\n',
                    'preload.ts': "import './otel';\n",
                    'otel.ts': 'export {};\n',
                    'broken.ts': "throw new Error('fixture: broken preload');\n"
                },
                [],
                ['preload.ts', 'broken.ts']
            );
            await expect(first.runtime.loadEntry()).rejects.toThrow();
            await first.runtime.stop();
            await writeFile(join(first.src, 'broken.ts'), 'export {};\n');
            const { runtime, events } = await first.restart();
            await runtime.loadEntry();

            await saveUntil(join(first.src, 'otel.ts'), 'export const changed = true;\n', () =>
                expect(events).toContainEqual({ type: 'change-needs', needs: 'quit' })
            );
        }, 60_000);
    });

    describe('before the bot asks for its imports', () => {
        it('asks for a restart when the bot reports a full reload', async () => {
            const { runtime, events } = await startedProject({
                'index.ts': "import.meta.hot?.send('seedcord:full-reload', {});\nexport const ready = true;\n"
            });

            await runtime.loadEntry();

            await vi.waitFor(() => expect(events).toContainEqual({ type: 'change-needs', needs: 'restart' }));
        }, 60_000);

        it('asks for a restart when you add the first page', async () => {
            const { src, events } = await startedProject({ 'index.ts': 'export const ready = true;\n' });
            const pageFolder = join(dirname(src), 'client', 'uptime');
            await mkdir(pageFolder, { recursive: true });

            await saveUntilRestartRequired(join(pageFolder, 'index.html'), '<p>uptime</p>\n', events);
        }, 60_000);

        it('asks for a restart when a file the entry imports is saved', async () => {
            const { src, runtime, events } = await startedProject({
                'index.ts': "export { greeting } from './plugin';\n",
                'plugin.ts': "export const greeting = 'before';\n"
            });
            await runtime.loadEntry();

            await saveUntilRestartRequired(join(src, 'plugin.ts'), "export const greeting = 'after';\n", events);
        }, 60_000);

        it('asks for a restart when a file two imports below the entry is saved', async () => {
            const { src, runtime, events } = await startedProject({
                'index.ts': "export { greeting } from './plugin';\n",
                'plugin.ts': "export { greeting } from './greeting';\n",
                'greeting.ts': "export const greeting = 'before';\n"
            });
            await runtime.loadEntry();

            await saveUntilRestartRequired(join(src, 'greeting.ts'), "export const greeting = 'after';\n", events);
        }, 60_000);
    });

    // records what the CLI sends, the way a started bot would get it
    const ASKING_BOT = `export { greeting } from './plugin';

export const received: [string, unknown][] = [];
import.meta.hot?.on('seedcord:bot-imports', (answer) => received.push(['seedcord:bot-imports', answer]));
import.meta.hot?.on('seedcord:hmr', (save) => {
    received.push(['seedcord:hmr', save]);
    if (save.file.endsWith('refused.ts')) import.meta.hot?.send('seedcord:restart-required', { file: save.file });
});
import.meta.hot?.send('seedcord:read-bot-imports', {});
`;

    async function startedAskingBot(files: Record<string, string>): Promise<{
        src: string;
        events: DevEvent[];
        received: [string, unknown][];
    }> {
        const { src, runtime, events } = await startedProject({ 'index.ts': ASKING_BOT, ...files });
        const { module } = await runtime.loadEntry();
        // justified: ASKING_BOT above exports received
        const { received } = module as { received: [string, unknown][] };
        // saving before the CLI gets the bot's question shows the restart card
        await vi.waitFor(() => expect(received).toContainEqual(['seedcord:bot-imports', expect.anything()]));
        return { src, events, received };
    }

    it('answers the bot with its code imports and asks for a restart when you save a ?raw one', async () => {
        const { src, received, events } = await startedAskingBot({
            'index.ts': [
                "import schema from './schema.sql?raw';",
                "import { PORT } from './plugin.ts';",
                'export const sql = schema + PORT;',
                ASKING_BOT
            ].join('\n'),
            'schema.sql': 'select 1;\n',
            'plugin.ts': "export const greeting = 'before';\nexport const PORT = 3000;\n"
        });

        expect(received).toContainEqual([
            'seedcord:bot-imports',
            { imports: [{ file: join(src, 'plugin.ts'), names: ['PORT', 'greeting'] }] }
        ]);
        await saveUntilRestartRequired(join(src, 'schema.sql'), 'select 2;\n', events);
    }, 60_000);

    it('asks for a restart when you delete a file that the bot file imports', async () => {
        const { src, events } = await startedAskingBot({ 'plugin.ts': "export const greeting = 'before';\n" });

        await rm(join(src, 'plugin.ts'));

        await vi.waitFor(() => expect(events).toContainEqual({ type: 'change-needs', needs: 'restart' }), {
            timeout: 10_000
        });
    }, 60_000);

    it('sends the bot an update for a file it imports once it has asked for its imports', async () => {
        const { src, received } = await startedAskingBot({
            'plugin.ts': "export { greeting } from './greeting';\n",
            'greeting.ts': "export const greeting = 'before';\n"
        });
        const [greeting, plugin] = [join(src, 'greeting.ts'), join(src, 'plugin.ts')];

        await saveUntil(greeting, "export const greeting = 'after';\n", () =>
            expect(received).toContainEqual([
                'seedcord:hmr',
                expect.objectContaining({ file: greeting, affectedModules: [greeting, plugin], botImports: [plugin] })
            ])
        );
    }, 60_000);

    it('sends the bot the plugin that loads the saved file with import()', async () => {
        // the plugin has to start again to get the saved page because its import() may only run once, like in an init()
        const { src, received } = await startedAskingBot({
            'plugin.ts': "export const greeting = 'hello';\n\nexport const page = () => import('./page');\n",
            'page.ts': "export const text = 'before';\n"
        });
        const [pageFile, plugin] = [join(src, 'page.ts'), join(src, 'plugin.ts')];

        await saveUntil(pageFile, "export const text = 'after';\n", () =>
            expect(received).toContainEqual([
                'seedcord:hmr',
                expect.objectContaining({ file: pageFile, botImports: [plugin] })
            ])
        );
    }, 60_000);

    it('sends the bot an old file when you rename it after dev started', async () => {
        const { src, received } = await startedAskingBot({
            'plugin.ts': "export const greeting = 'before';\n",
            'staged.ts': 'export const moved = true;\n'
        });
        const moved = join(src, 'moved.ts');

        await rename(join(src, 'staged.ts'), moved);

        await vi.waitFor(
            () => expect(received).toContainEqual(['seedcord:hmr', expect.objectContaining({ file: moved })]),
            { timeout: 10_000 }
        );
    }, 60_000);

    it("sends the bot a saved file outside the bot's root, like a folder that a plugin watches", async () => {
        const { src, received } = await startedAskingBot({ 'plugin.ts': "export const greeting = 'before';\n" });
        const locale = join(dirname(src), 'locales', 'en-US.ftl');
        await mkdir(dirname(locale), { recursive: true });

        await saveUntil(locale, 'hello = Hello\n', () =>
            expect(received).toContainEqual(['seedcord:hmr', expect.objectContaining({ file: locale })])
        );
    }, 60_000);

    describe('which saves reach the bot', () => {
        it('sends the bot a saved file whose import gives its contents, and skips one whose import gives its path', async () => {
            const { src, events, received } = await startedAskingBot({
                'plugin.ts': [
                    "import stylesheet from './page.css?url';",
                    "import notes from './notes.txt?raw';",
                    'export const greeting = stylesheet + notes;',
                    ''
                ].join('\n'),
                'page.css': 'body { color: red; }\n',
                'notes.txt': 'before\n'
            });
            const [stylesheet, notes] = [join(src, 'page.css'), join(src, 'notes.txt')];

            await writeFile(stylesheet, 'body { color: blue; }\n');
            await saveUntil(notes, 'after\n', () =>
                expect(received).toContainEqual(['seedcord:hmr', expect.objectContaining({ file: notes })])
            );

            expect(received).not.toContainEqual(['seedcord:hmr', expect.objectContaining({ file: stylesheet })]);
            expect(events).not.toContainEqual({ type: 'change-needs', needs: 'restart' });
        }, 60_000);

        it("skips a saved page in the client folder that the bot doesn't import", async () => {
            const { src, received } = await startedAskingBot({
                'plugin.ts': "export const greeting = 'before';\n",
                '../client/home/index.html': '<p>home</p>'
            });
            const [page, plugin] = [join(dirname(src), 'client', 'home', 'page.tsx'), join(src, 'plugin.ts')];

            await writeFile(page, 'export const page = 1;\n');
            await saveUntil(plugin, "export const greeting = 'after';\n", () =>
                expect(received).toContainEqual(['seedcord:hmr', expect.objectContaining({ file: plugin })])
            );

            expect(received).not.toContainEqual(['seedcord:hmr', expect.objectContaining({ file: page })]);
        }, 60_000);
    });

    it('sends the bot a file you break and then put back', async () => {
        const code = "export const greeting = 'hello';\n";
        const { src, received } = await startedAskingBot({ 'plugin.ts': code });
        const plugin = join(src, 'plugin.ts');

        await saveUntil(plugin, 'export const greeting = ;\n', () =>
            expect(updatesFor(received, plugin).length).toBeGreaterThan(0)
        );
        const afterBreak = updatesFor(received, plugin).length;
        await saveUntil(plugin, code, () => expect(updatesFor(received, plugin).length).toBeGreaterThan(afterBreak));
    }, 60_000);

    it('sends the bot a saved file whose code only moved down a line', async () => {
        // the bot's stack traces would point at the old lines without the update
        const { src, received } = await startedAskingBot({ 'plugin.ts': "export const greeting = 'hello';\n" });
        const plugin = join(src, 'plugin.ts');

        await saveUntil(plugin, "\nexport const greeting = 'hello';\n", () =>
            expect(received).toContainEqual(['seedcord:hmr', expect.objectContaining({ file: plugin })])
        );
    }, 60_000);

    it('sends the bot a file you delete and write back with the same code', async () => {
        const code = "export const greeting = 'hello';\n";
        const { src, received } = await startedAskingBot({ 'plugin.ts': code });
        const plugin = join(src, 'plugin.ts');

        await rm(plugin);
        await vi.waitFor(
            () => expect(updatesFor(received, plugin)).toContainEqual(expect.objectContaining({ type: 'delete' })),
            {
                timeout: 10_000
            }
        );
        const afterDelete = updatesFor(received, plugin).length;
        // the watcher can report the write as a change under load
        await saveUntil(plugin, code, () => expect(updatesFor(received, plugin).length).toBeGreaterThan(afterDelete));
    }, 60_000);

    it("asks for a restart when the bot answers that it can't reload the save", async () => {
        const { src, events } = await startedAskingBot({
            'plugin.ts': "export { greeting } from './refused';\n",
            'refused.ts': "export const greeting = 'before';\n"
        });

        await saveUntilRestartRequired(join(src, 'refused.ts'), "export const greeting = 'after';\n", events);
    }, 60_000);

    it('asks for a restart when the bot file is saved, even after the bot asked for its imports', async () => {
        const { src, events } = await startedAskingBot({ 'plugin.ts': "export const greeting = 'before';\n" });

        await saveUntilRestartRequired(join(src, 'index.ts'), `${ASKING_BOT}export const saved = true;\n`, events);
    }, 60_000);

    describe('with hmr.restart', () => {
        it('asks for a restart when a file that an hmr.restart match imports is saved', async () => {
            const { src, runtime, events } = await startedProject(
                {
                    'index.ts': 'export const ready = true;\n',
                    'schema/user.ts': "export { field } from '../field';\n",
                    'field.ts': "export const field = 'before';\n"
                },
                ['schema/**']
            );
            await runtime.importModule(join(src, 'schema', 'user.ts'));

            await saveUntilRestartRequired(join(src, 'field.ts'), "export const field = 'after';\n", events);
        }, 60_000);

        it('asks for a restart when a file that no module imports matches hmr.restart', async () => {
            const { src, events } = await startedProject(
                { 'index.ts': 'export const ready = true;\n', 'schema/user.prisma': 'model User {}\n' },
                ['schema/**']
            );

            await saveUntilRestartRequired(join(src, 'schema', 'user.prisma'), 'model User { id Int }\n', events);
        }, 60_000);

        it('asks for a restart when an hmr.restart match that the bot imports with ?url is saved', async () => {
            const { src, runtime, events } = await startedProject(
                {
                    'index.ts': 'export const ready = true;\n',
                    'schema/user.ts': "import stylesheet from './page.css?url';\n\nexport const page = stylesheet;\n",
                    'schema/page.css': 'body { color: red; }\n'
                },
                ['schema/page.css']
            );
            await runtime.importModule(join(src, 'schema', 'user.ts'));

            await saveUntilRestartRequired(join(src, 'schema', 'page.css'), 'body { color: blue; }\n', events);
        }, 60_000);

        it('asks for a restart when an hmr.restart match outside root is saved', async () => {
            const { src, events } = await startedProject({ 'index.ts': 'export const ready = true;\n' }, [
                '../prisma/**'
            ]);
            const prisma = join(dirname(src), 'prisma');
            await mkdir(prisma, { recursive: true });
            await writeFile(join(prisma, 'schema.prisma'), 'model User {}\n');

            await saveUntilRestartRequired(join(prisma, 'schema.prisma'), 'model User { id Int }\n', events);
        }, 60_000);
    });

    it.each([
        ['seedcord.config.ts', 'export default { dev: { idleAnimation: false } };\n'],
        ['.env', 'GREETING=after\n'],
        ['package.json', '{ "name": "hmr-fixture", "type": "module", "version": "1.0.1" }\n'],
        ['tsconfig.json', '{}\n']
    ])(
        'asks for a restart when %s beside the config is saved',
        async (file, text) => {
            const { src, events } = await startedProject({ 'index.ts': 'export const ready = true;\n' });

            await saveUntilRestartRequired(join(dirname(src), file), text, events);
        },
        60_000
    );

    it.each(['.env', '.env.development.local'])(
        'keeps importing modules after %s is saved',
        async (envFile) => {
            const { src, runtime, events } = await startedProject({ 'index.ts': 'export const ready = true;\n' });

            await saveUntilRestartRequired(join(dirname(src), envFile), 'GREETING=after\n', events);

            await expect(runtime.importModule(join(src, 'index.ts'))).resolves.toMatchObject({ ready: true });
        },
        20_000
    );
});
