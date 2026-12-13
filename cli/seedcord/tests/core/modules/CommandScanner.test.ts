import { mkdir, mkdtempDisposable, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { BuilderComponent, RegisterCommand } from '@seedcord/core';
import { SeedcordErrorCode } from '@seedcord/errors';
import { describe, expect, it } from 'vite-plus/test';

import { CommandScanner } from '#core/modules/CommandScanner';
import { ProjectFiles } from '#core/project/ProjectFiles';
import { realPath } from '#core/project/realPath';
import { emptyModuleGraph } from '#tests/emptyModuleGraph';
import { resolvedConfigOf } from '#tests/resolvedConfigOf';

import type { ModuleLoader } from '#core/modules/ModuleLoader';
import type { RealPath } from '#core/project/realPath';
import type { RESTPostAPIApplicationCommandsJSONBody } from 'discord-api-types/v10';

function filesAt(root: RealPath): ProjectFiles {
    return new ProjectFiles(resolvedConfigOf(root, { root }));
}

const UNCHANGED = { prepareCommands: () => Promise.resolve(), contributions: [] };

function pollCommand(): new () => BuilderComponent<'command'> {
    class PollCommand extends BuilderComponent<'command'> {
        public constructor() {
            super('command');
            this.instance.setName('poll').setDescription('Starts a poll');
        }
    }
    RegisterCommand('global')(PollCommand);
    return PollCommand;
}

function recordingLoader(imported: string[]): ModuleLoader {
    return {
        importModule: <TModule>(entryPath: string) => {
            imported.push(entryPath);
            // justified: an empty object gives the scanner zero exports to read
            return Promise.resolve({} as TModule);
        },
        ...emptyModuleGraph
    };
}

describe('CommandScanner', () => {
    it('skips dot-folders and node_modules in the commands folder, the same as the bot', async () => {
        await using commands = await mkdtempDisposable(join(tmpdir(), 'scan-'));
        const root = realPath(commands.path);
        await writeFile(join(root, 'ban.ts'), 'export {};\n');
        for (const folder of ['.drafts', 'node_modules/pkg']) {
            await mkdir(join(root, folder), { recursive: true });
            await writeFile(join(root, folder, 'kick.ts'), 'export {};\n');
        }
        const imported: string[] = [];

        await new CommandScanner(recordingLoader(imported), filesAt(root), UNCHANGED).scan('.');

        expect(imported).toEqual([join(root, 'ban.ts')]);
    });

    it('blames the file that defines a command when a barrel sorted first re-exports it', async () => {
        await using commands = await mkdtempDisposable(join(tmpdir(), 'scan-barrel-'));
        const root = realPath(commands.path);
        const barrel = join(root, 'All.ts');
        const defining = join(root, 'ban.ts');
        await writeFile(barrel, 'export {};\n');
        await writeFile(defining, 'export {};\n');

        class Ban extends BuilderComponent<'command'> {
            public constructor() {
                super('command');
                throw new Error('the database was not ready');
            }
        }
        RegisterCommand('global')(Ban);
        const modules: ModuleLoader = {
            ...emptyModuleGraph,
            // justified: both files export the class, the barrel by re-exporting it
            importModule: <TModule>() => Promise.resolve({ Ban } as TModule),
            evaluated: () => [
                { id: barrel, file: barrel, exports: { Ban }, imports: new Set([defining]) },
                { id: defining, file: defining, exports: { Ban }, imports: new Set() }
            ]
        };

        const caught: unknown = await new CommandScanner(modules, filesAt(root), UNCHANGED)
            .scan('.')
            .catch((error: unknown) => error);

        expect(caught).toMatchObject({ code: SeedcordErrorCode.CliCommandConstructorThrew });
        expect(String(caught)).toContain('ban.ts');
        expect(String(caught)).not.toContain('All.ts');
    });

    it('reports every file that fails to import', async () => {
        await using commands = await mkdtempDisposable(join(tmpdir(), 'scan-broken-'));
        const root = realPath(commands.path);
        for (const name of ['ban.ts', 'kick.ts']) await writeFile(join(root, name), 'export {};\n');
        const modules: ModuleLoader = {
            ...emptyModuleGraph,
            importModule: (entryPath: string) => Promise.reject(new Error(`cannot import ${entryPath}`))
        };

        const caught: unknown = await new CommandScanner(modules, filesAt(root), UNCHANGED)
            .scan('.')
            .catch((error: unknown) => error);

        expect(caught).toBeInstanceOf(AggregateError);
        expect((caught as AggregateError).errors).toHaveLength(2);
    });

    it('throws CorePathOutsideRoot for a commands folder outside root, the same as the bot', async () => {
        await using root = await mkdtempDisposable(join(tmpdir(), 'scan-root-'));
        await using elsewhere = await mkdtempDisposable(join(tmpdir(), 'scan-elsewhere-'));

        const scan = new CommandScanner(recordingLoader([]), filesAt(realPath(root.path)), UNCHANGED).scan(
            elsewhere.path
        );

        await expect(scan).rejects.toMatchObject({ code: SeedcordErrorCode.CorePathOutsideRoot });
    });

    it('returns the commands that the plugins prepared', async () => {
        await using commands = await mkdtempDisposable(join(tmpdir(), 'scan-prepared-'));
        const root = realPath(commands.path);
        const file = join(root, 'ban.ts');
        await writeFile(file, 'export {};\n');
        class Ban extends BuilderComponent<'command'> {
            public constructor() {
                super('command');
                this.instance.setName('ban').setDescription('Bans someone');
            }
        }
        RegisterCommand('global')(Ban);
        const modules: ModuleLoader = {
            ...emptyModuleGraph,
            // justified: the file exports only the class
            importModule: <TModule>() => Promise.resolve({ Ban } as TModule),
            evaluated: () => [{ id: file, file, exports: { Ban }, imports: new Set() }]
        };
        const localizing = {
            prepareCommands: (bodies: readonly RESTPostAPIApplicationCommandsJSONBody[]) => {
                for (const body of bodies) body.name_localizations = { pl: 'zbanuj' };
                return Promise.resolve();
            },
            contributions: []
        };

        const found = await new CommandScanner(modules, filesAt(root), localizing).scan('.');

        expect(found?.[0]?.json.name_localizations).toEqual({ pl: 'zbanuj' });
    });

    it("finds a plugin's contributed commands, from that plugin, without a commands folder", async () => {
        await using root = await mkdtempDisposable(join(tmpdir(), 'scan-contributed-'));
        const PollCommand = pollCommand();
        const plugins = { ...UNCHANGED, contributions: [{ key: 'polls', classes: [PollCommand] }] };

        const found = await new CommandScanner(recordingLoader([]), filesAt(realPath(root.path)), plugins).scan(
            undefined
        );

        expect(found?.map(({ className, sourceFile }) => [className, sourceFile])).toEqual([
            ['PollCommand', 'polls plugin']
        ]);
    });

    it('returns undefined without a commands folder or a contributed command', async () => {
        await using root = await mkdtempDisposable(join(tmpdir(), 'scan-nothing-'));

        const found = await new CommandScanner(recordingLoader([]), filesAt(realPath(root.path)), UNCHANGED).scan(
            undefined
        );

        expect(found).toBeUndefined();
    });

    it("lists a command once when the bot's folder also exports what a plugin contributes", async () => {
        await using commands = await mkdtempDisposable(join(tmpdir(), 'scan-both-'));
        const root = realPath(commands.path);
        const file = join(root, 'poll.ts');
        await writeFile(file, 'export {};\n');
        const PollCommand = pollCommand();
        const modules: ModuleLoader = {
            ...emptyModuleGraph,
            // justified: the file exports only the class
            importModule: <TModule>() => Promise.resolve({ PollCommand } as TModule),
            evaluated: () => [{ id: file, file, exports: { PollCommand }, imports: new Set() }]
        };
        const plugins = { ...UNCHANGED, contributions: [{ key: 'polls', classes: [PollCommand] }] };

        const found = await new CommandScanner(modules, filesAt(root), plugins).scan('.');

        expect(found?.map(({ sourceFile }) => sourceFile)).toEqual([file]);
    });
});
