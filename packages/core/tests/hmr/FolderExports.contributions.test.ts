import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { HostPlugins } from '@seedcord/types/internal';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { FolderExports } from '#hmr/FolderExports';
import { contributing, replaceFirstPlugin } from '#tests/utils/contributing';
import { fakeLogger, isUnit } from '#tests/utils/folderExports';
import { TestPluginHost } from '#tests/utils/TestPluginHost';

import type { TestUnit } from '#tests/utils/folderExports';

interface HandlersFolder extends Disposable {
    readonly root: string;
    readonly handlers: string;
    write(name: string, source: string): string;
}

function handlersFolder(): HandlersFolder {
    // macOS tmpdir is a symlink into /private. Without realpath, vitest imports the re-exported class twice
    const root = realpathSync(mkdtempSync(join(tmpdir(), 'folder-contributions-')));
    const handlers = join(root, 'handlers');
    mkdirSync(handlers);
    return {
        root,
        handlers,
        write: (name, source) => {
            const file = join(handlers, name);
            writeFileSync(file, source);
            return file;
        },
        [Symbol.dispose]: () => rmSync(root, { recursive: true, force: true })
    };
}

// seedcord dev sends a path like this after you save the plugin's own file, outside every folder
const SAVED_PLUGIN = '/bot/Polls.mjs';

class PollButton {
    public readonly route = 'poll';
}
class VoteCounter {
    public readonly count = 0;
}

describe('FolderExports with contributions', () => {
    let register: ReturnType<typeof vi.fn<(unit: TestUnit, from: string) => void>>;
    let unregister: ReturnType<typeof vi.fn<(unit: TestUnit) => void>>;

    beforeEach(() => {
        register = vi.fn<(unit: TestUnit, from: string) => void>();
        unregister = vi.fn<(unit: TestUnit) => void>();
    });

    const unregistered = (): string[] => unregister.mock.calls.map(([unit]) => unit.name);
    const sources = (): [string, string][] => register.mock.calls.map(([unit, from]) => [unit.name, from]);

    function folderOn(bot: TestPluginHost, folderDir: string | null = null): FolderExports<TestUnit> {
        return new FolderExports<TestUnit>({
            dir: folderDir,
            is: isUnit,
            register,
            unregister,
            logger: fakeLogger().logger,
            host: bot
        });
    }

    it("registers each plugin's classes after the folder's, from that plugin", async () => {
        using folder = handlersFolder();
        const file = folder.write('Ping.mjs', 'export class Ping {}\n');
        const bot = new TestPluginHost().attach('polls', contributing(PollButton));

        await folderOn(bot, folder.handlers).load();

        expect(sources()).toEqual([
            ['Ping', file],
            ['PollButton', 'polls plugin']
        ]);
    });

    it('loads only the contributed classes without a folder', async () => {
        const bot = new TestPluginHost().attach('polls', contributing(PollButton));

        await folderOn(bot).load();

        expect(sources()).toEqual([['PollButton', 'polls plugin']]);
    });

    it('registers a class once when the bot also re-exports it from its folder', async () => {
        using folder = handlersFolder();
        const shared = join(folder.root, 'shared.mjs');
        writeFileSync(shared, 'export class Shared {}\n');
        const imported = (await import(shared)) as { Shared: TestUnit };
        const file = folder.write('reexport.mjs', `export { Shared } from ${JSON.stringify(shared)};\n`);
        const bot = new TestPluginHost().attach('polls', contributing(imported.Shared));

        await folderOn(bot, folder.handlers).load();

        expect(sources()).toEqual([['Shared', file]]);
        expect(bot[HostPlugins].unloadedContributions).toEqual(new Map());
    });

    it('returns contributed classes from scan() without registering them', async () => {
        const bot = new TestPluginHost().attach('polls', contributing(PollButton));

        expect(await folderOn(bot).scan()).toEqual([PollButton]);
        expect(register).not.toHaveBeenCalled();
    });

    it('swaps the classes after seedcord dev replaces the plugin', async () => {
        const bot = new TestPluginHost().attach('polls', contributing(PollButton));
        const contributed = folderOn(bot);
        await contributed.load();
        register.mockClear();

        replaceFirstPlugin(bot, contributing(VoteCounter));
        await contributed.handle({ file: SAVED_PLUGIN, type: 'update' });

        expect(unregistered()).toEqual(['PollButton']);
        expect(sources()).toEqual([['VoteCounter', 'polls plugin']]);
    });

    it('retries the swap on the next save after the new classes fail to register', async () => {
        const bot = new TestPluginHost().attach('polls', contributing(PollButton));
        const contributed = folderOn(bot);
        await contributed.load();
        register.mockClear();
        register.mockImplementationOnce(() => {
            throw new Error('route taken');
        });

        replaceFirstPlugin(bot, contributing(VoteCounter));
        await contributed.handle({ file: SAVED_PLUGIN, type: 'update' });
        await contributed.handle({ file: '/bot/Other.mjs', type: 'update' });

        expect(sources()).toEqual([
            ['VoteCounter', 'polls plugin'],
            ['VoteCounter', 'polls plugin']
        ]);
        expect(bot[HostPlugins].unloadedContributions).toEqual(new Map());
    });

    it('leaves the classes registered when you save a file that keeps the plugin', async () => {
        const bot = new TestPluginHost().attach('polls', contributing(PollButton));
        const contributed = folderOn(bot);
        await contributed.load();
        register.mockClear();

        await contributed.handle({ file: '/bot/Other.mjs', type: 'update' });

        expect(register).not.toHaveBeenCalled();
        expect(unregister).not.toHaveBeenCalled();
    });
});
