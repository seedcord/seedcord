import { chmod, mkdir, mkdtempDisposable, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { SeedcordErrorCode } from '@seedcord/errors';
import { BotLayout } from '@seedcord/utils/internal';
import { createServer } from 'vite';
import { describe, expect, it, onTestFinished } from 'vite-plus/test';

import { ProjectFiles } from '#core/project/ProjectFiles';
import { realPath } from '#core/project/realPath';
import { resolvedConfigOf } from '#tests/resolvedConfigOf';
import { writeFiles } from '#tests/tempProject';

import type { RealPath } from '#core/project/realPath';

async function projectRoot(): Promise<RealPath> {
    const tmp = await mkdtempDisposable(join(tmpdir(), 'seedcord-files-'));
    onTestFinished(() => tmp.remove());
    return realPath(tmp.path);
}

function filesUnder(root: RealPath): ProjectFiles {
    return new ProjectFiles(resolvedConfigOf(root, { root }));
}

// import.meta.glob's output lists each match as a "./key": entry, relative to base
async function globKeys(root: string, globs: string[]): Promise<string[]> {
    await writeFile(
        join(root, '.probe.ts'),
        `export default import.meta.glob(${JSON.stringify(globs)}, { base: '/' });\n`
    );
    const server = await createServer({ root, configFile: false, logLevel: 'silent', server: { watch: null } });
    onTestFinished(() => server.close());
    const transformed = await server.transformRequest('/.probe.ts');
    const keys = (transformed?.code ?? '')
        .matchAll(/"\.?(\/[^"]+)":/g)
        .map(([, key]) => key ?? '')
        .toArray();
    expect(keys).not.toEqual([]);
    return keys.toSorted();
}

describe('the build globs', () => {
    it.for([
        { shape: 'root is the project folder', rootDir: '.', listedDir: './locales' },
        { shape: 'files lists the project folder beside a src root', rootDir: './src', listedDir: '.' }
    ])('match the files the layout says belong to the bot when $shape', async ({ rootDir, listedDir }) => {
        const projectDir = await projectRoot();
        const tree = [
            'handlers/Ping.ts',
            'handlers/Dice.tsx',
            'handlers/types.d.ts',
            'handlers/.drafts/Draft.ts',
            'node_modules/pkg/index.js',
            'dist/index.mjs',
            'logs/today.log',
            'src/dist/shape.ts',
            'seedcord.config.ts',
            'package.json',
            'tsconfig.build.json',
            'bun.lock',
            'locales/package.json',
            'locales/en.json',
            'locales/theme.ts',
            'locales/.cache/stale.json',
            'locales/node_modules/pkg/data.json'
        ];
        for (const file of tree) {
            await mkdir(join(projectDir, file, '..'), { recursive: true });
            await writeFile(join(projectDir, file), '{}\n');
        }
        const files = new ProjectFiles(
            resolvedConfigOf(projectDir, {
                root: realPath(join(projectDir, rootDir)),
                files: [realPath(join(projectDir, listedDir))]
            })
        );
        const { layout } = files;
        const keyOf = (file: string): string => BotLayout.keyUnder(projectDir, file);
        const listed = tree.map((file) => join(projectDir, file)).filter((file) => layout.isListedFile(file));
        const modules = await files.modulePaths();

        await expect(globKeys(projectDir, layout.moduleGlobs(rootDir))).resolves.toEqual(modules.map(keyOf));
        await expect(globKeys(projectDir, layout.listedFileGlobs(rootDir))).resolves.toEqual(
            listed.map(keyOf).toSorted()
        );
    });

    it.for(['[en]', '{en,fr}', '(en)', '@(en)', '+(en)'])(
        'match every file in a listed folder named %s',
        async (folder) => {
            const root = await projectRoot();
            await mkdir(join(root, folder));
            await writeFile(join(root, folder, 'hi.json'), '{}\n');
            const { layout } = new ProjectFiles(
                resolvedConfigOf(root, { root, files: [realPath(join(root, folder))] })
            );

            await expect(globKeys(root, layout.listedFileGlobs())).resolves.toEqual([`/${folder}/hi.json`]);
        }
    );
});

describe('ProjectFiles', () => {
    // the bot and its plugins run between the load checks and the bundle
    it('lists a folder created after the # check ran', async () => {
        const root = await projectRoot();
        const files = filesUnder(root);

        await files.pathsWithHash();
        await mkdir(join(root, 'made-on-load'));
        const { folders } = await files.builtLists();

        expect(folders).toContain('/made-on-load');
    });

    it('lists the emojis folder for a built bot without the file paths', async () => {
        const root = await projectRoot();
        await mkdir(join(root, 'emojis'));
        await writeFile(join(root, 'emojis', 'confirmation_check.png'), '');

        const { emojis } = await filesUnder(root).builtLists();

        expect(emojis).toEqual([{ key: 'ConfirmationCheck', name: 'confirmation_check' }]);
    });

    it('lists only files as modules when a folder is named like one', async () => {
        const root = await projectRoot();
        await mkdir(join(root, 'handlers', 'group.ts'), { recursive: true });
        await writeFile(join(root, 'handlers', 'group.ts', 'Ping.ts'), 'export {};\n');

        await expect(filesUnder(root).modulePaths()).resolves.toEqual([join(root, 'handlers', 'group.ts', 'Ping.ts')]);
    });

    it.each([
        ['loads a client folder without a page as bot code', {}, ['client/Ready.ts']],
        ['skips the client folder once it holds a page', { 'client/home/index.html': '<p>home</p>' }, []]
    ])('%s', async (_case, pages, modules) => {
        const root = await projectRoot();
        await writeFiles(root, { 'client/Ready.ts': 'export {};\n', ...pages });

        await expect(filesUnder(root).modulePaths()).resolves.toEqual(modules.map((file) => join(root, file)));
    });

    it('skips a project file written beside the config after the layout was read', async () => {
        const root = await projectRoot();
        const { layout } = filesUnder(root);

        await writeFile(join(root, 'tsconfig.json'), '{}\n');

        expect(layout.isSkipped(join(root, 'tsconfig.json'))).toBe(true);
    });

    // root reads a folder whatever its mode.
    // windows ignores the posix mode bits.
    it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)(
        'throws CorePathUnreadable for a folder it cannot read',
        async () => {
            const root = await projectRoot();
            const locked = join(root, 'locked');
            await mkdir(locked);
            await chmod(locked, 0o000);
            onTestFinished(() => chmod(locked, 0o700));

            await expect(filesUnder(root).pathsWithHash()).rejects.toMatchObject({
                code: SeedcordErrorCode.CorePathUnreadable,
                message: expect.stringContaining('locked') as string
            });
        }
    );
});
