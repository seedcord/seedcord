import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { HostPlugins } from '@seedcord/types/internal';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { FolderExports } from '#hmr/FolderExports';
import { contributing, replacePlugin } from '#tests/utils/contributing';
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

        replacePlugin(bot, 'polls', contributing(VoteCounter));
        await contributed.handle({ file: SAVED_PLUGIN, type: 'update' });

        expect(unregistered()).toEqual(['PollButton']);
        expect(sources()).toEqual([['VoteCounter', 'polls plugin']]);
    });

    // the plugin's new classes fail to register on the next handle(), like a route that another class holds
    async function swapThatFails(): Promise<{ bot: TestPluginHost; contributed: FolderExports<TestUnit> }> {
        const bot = new TestPluginHost().attach('polls', contributing(PollButton));
        const contributed = folderOn(bot);
        await contributed.load();
        register.mockClear();
        register.mockImplementationOnce(() => {
            throw new Error('route taken');
        });
        replacePlugin(bot, 'polls', contributing(VoteCounter));
        return { bot, contributed };
    }

    it('rolls back to the old classes after the new ones fail to register, then retries on the next save', async () => {
        const { bot, contributed } = await swapThatFails();

        await contributed.handle({ file: SAVED_PLUGIN, type: 'update' });
        await contributed.handle({ file: '/bot/Other.mjs', type: 'update' });

        expect(sources()).toEqual([
            ['VoteCounter', 'polls plugin'],
            ['PollButton', 'polls plugin'],
            ['VoteCounter', 'polls plugin']
        ]);
        expect(unregistered()).toEqual(['PollButton', 'PollButton']);
        expect(bot[HostPlugins].unloadedContributions).toEqual(new Map());
    });

    it("doesn't register the old classes again when the new ones fail and the event sets rollback to false", async () => {
        const { contributed } = await swapThatFails();

        await contributed.handle({ file: SAVED_PLUGIN, type: 'update', rollback: false });

        expect(sources()).toEqual([['VoteCounter', 'polls plugin']]);
    });

    it('swaps a route between two plugins that seedcord dev reloads in one save', async () => {
        class OldPoll {
            public readonly route = 'poll';
        }
        class OldVote {
            public readonly route = 'vote';
        }
        class NewPoll {
            public readonly route = 'vote';
        }
        class NewVote {
            public readonly route = 'poll';
        }
        const routeOf = (Unit: TestUnit): string => String(Reflect.get(new Unit() as object, 'route'));
        const taken = new Map<string, string>();
        register.mockImplementation((unit) => {
            const route = routeOf(unit);
            if (taken.has(route)) throw new Error(`${route} is taken`);
            taken.set(route, unit.name);
        });
        unregister.mockImplementation((unit) => taken.delete(routeOf(unit)));
        const bot = new TestPluginHost().attach('polls', contributing(OldPoll)).attach('votes', contributing(OldVote));
        const contributed = folderOn(bot);
        await contributed.load();

        replacePlugin(bot, 'polls', contributing(NewPoll));
        replacePlugin(bot, 'votes', contributing(NewVote));
        await contributed.handle({ file: SAVED_PLUGIN, type: 'update' });

        expect(Object.fromEntries(taken)).toEqual({ poll: 'NewVote', vote: 'NewPoll' });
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
