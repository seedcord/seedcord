import { mkdir, mkdtempDisposable, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout } from 'node:timers/promises';

import { describe, expect, it } from 'vite-plus/test';

import { ServerDevRuntime } from '#commands/dev/runtime/ServerDevRuntime';
import { linkPackages } from '#tests/edgeFolder';
import { tempProject } from '#tests/tempProject';

import { devConfigFor, devContextFor } from './devConfigFor';
import { saveUntil } from './saveUntil';

import type { FolderExports } from '@seedcord/core/plugin';

// a plain ServerHost runs the real reload path without a Discord bot
const botFile = (loadsWeb: string): string => `import { REST } from '@discordjs/rest';
import { CoordinatedShutdown, CoordinatedStartup, ServerHost } from '@seedcord/core/node';

${loadsWeb}

class Bot extends ServerHost {
    config = { server: { port: false } };
    rest = new REST();
    applicationId = 'app-1';

    constructor() {
        super('gateway', new CoordinatedShutdown(), new CoordinatedStartup(), undefined);
    }

    run() {
        return this.init();
    }
}

export const bot = new Bot().attach('web', Web);
await bot.run();
`;

const webPlugin = (version: string): string => `import { Plugin } from '@seedcord/core/plugin';

export class Web extends Plugin {
    version = '${version}';
}
`;

const FIXTURE_SETTLE_MS = 500;

const EMOJIS_SLOT = "Symbol.for('seedcord-test:emojis')";
const READ_DOT = `globalThis[${EMOJIS_SLOT}].Dot`;

// a FolderExports imports the cards folder the way it imports a handler folder. Emojis already has Dot before the first save
const CARDS_ENTRY = `import { FolderExports } from '@seedcord/core/plugin';
import { accessorStore, guardedAccessor, PluginRegistry } from '@seedcord/core/internal';
import { Logger } from '@seedcord/logger';
import { HostPlugins } from '@seedcord/types/internal';

const store = accessorStore();
store.Dot = 'dot';
Reflect.set(globalThis, ${EMOJIS_SLOT}, guardedAccessor('Emojis', store));

export const loaded = new Map();
export const folder = new FolderExports({
    dir: import.meta.dirname + '/cards',
    is: (value) => typeof value === 'function',
    register: (card) => loaded.set('card', card),
    unregister: () => loaded.delete('card'),
    logger: new Logger('Cards'),
    host: { [HostPlugins]: new PluginRegistry() }
});
await folder.load();
`;

interface CardClass {
    readonly version: string;
}

interface ReloadingBot extends AsyncDisposable {
    readonly web: { readonly version: string };
}

describe('dev runtime on a node bot', () => {
    it.each([
        ['an import', "import { Web } from './Web';"],
        ['await import()', "const { Web } = await import('./Web');"]
    ])(
        "runs a plugin's new code after you save its file when the bot file loads it with %s",
        async (_how, loadsWeb) => {
            await using project = await mkdtempDisposable(join(tmpdir(), 'seedcord-dev-reload-'));
            const src = join(project.path, 'src');
            await mkdir(src, { recursive: true });
            await linkPackages(project.path, ['@seedcord', '@discordjs', 'envapt']);
            await writeFile(join(project.path, 'package.json'), JSON.stringify({ name: 'bot', type: 'module' }));
            await writeFile(join(project.path, 'seedcord.config.ts'), 'export default {};\n');
            await writeFile(join(src, 'bot.ts'), botFile(loadsWeb));
            await writeFile(join(src, 'Web.ts'), webPlugin('before'));
            // macOS reports a write late to a watcher that starts within about 50ms of it when the machine is idle.
            // dev takes that late event for a file you saved while the bot starts. PluginReloader.learn() can't recover from that.
            // the extra margin covers a busy CI machine
            await setTimeout(FIXTURE_SETTLE_MS);

            const config = devConfigFor(project.path, 'bot.ts');
            const runtime = new ServerDevRuntime(config);
            await using _runtime = { [Symbol.asyncDispose]: () => runtime.stop() };
            await runtime.start(devContextFor(config));
            const { module } = await runtime.loadEntry();
            // justified: botFile() above exports a ServerHost, which disposes itself, with a Web plugin at web
            await using bot = (module as { bot: ReloadingBot }).bot;
            expect(bot.web.version).toBe('before');

            await saveUntil(join(src, 'Web.ts'), webPlugin('after'), () => expect(bot.web.version).toBe('after'));
        },
        60_000
    );

    it('fails the reload of a handler that reads Emojis at its top level, and keeps the last version', async () => {
        await using project = await tempProject({
            'package.json': JSON.stringify({ name: 'bot', type: 'module' }),
            'seedcord.config.ts': 'export default {};\n',
            'src/bot.ts': CARDS_ENTRY,
            'src/cards/Card.ts': "export class Card { static version = 'first'; }\n"
        });
        await linkPackages(project.root, ['@seedcord', '@discordjs', 'envapt']);
        const card = join(project.root, 'src', 'cards', 'Card.ts');

        const config = devConfigFor(project.root, 'bot.ts');
        const runtime = new ServerDevRuntime(config);
        await using _runtime = { [Symbol.asyncDispose]: () => runtime.stop() };
        await runtime.start(devContextFor(config));
        const { module } = await runtime.loadEntry();
        // justified: CARDS_ENTRY above exports these two
        const { folder, loaded } = module as { folder: FolderExports<CardClass>; loaded: Map<string, CardClass> };
        const saved = async (source: string): Promise<string | undefined> => {
            await writeFile(card, source);
            await folder.handle({ file: card, type: 'update' });
            return loaded.get('card')?.version;
        };

        const plain = await saved("export class Card { static version = 'second'; }\n");
        const readsDot = await saved(
            `export const dot = ${READ_DOT};\nexport class Card { static version = 'third'; }\n`
        );

        expect([plain, readsDot]).toEqual(['second', 'second']);
    }, 60_000);
});
