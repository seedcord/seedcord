import { execFile } from 'node:child_process';
import { mkdir, mkdtempDisposable, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

import { describe, expect, it, onTestFinished } from 'vite-plus/test';

import { Workspace } from '#src/lib/Workspace';
import { resolvePackages } from '#src/release/release-packages';

const run = promisify(execFile);

async function tagRelease(cwd: string, tag: string): Promise<void> {
    const identity = ['-c', 'user.name=Release Test', '-c', 'user.email=release@example.test'];
    await run('git', ['init', '--quiet'], { cwd });
    await run('git', ['add', '.'], { cwd });
    await run('git', [...identity, 'commit', '--quiet', '--no-gpg-sign', '-m', 'release'], { cwd });
    await run('git', ['tag', tag], { cwd });
}

async function workspaceWith(
    changelogs: Record<string, string>,
    manifests: Record<string, Record<string, string>> = {}
): Promise<Workspace> {
    const tmp = await mkdtempDisposable(path.join(tmpdir(), 'release-packages-'));
    onTestFinished(() => tmp.remove());
    const rootDir = tmp.path;
    const packages = [];

    for (const [name, changelog] of Object.entries(changelogs)) {
        const dir = path.join(rootDir, 'packages', name.replace('@seedcord/', ''));
        await mkdir(dir, { recursive: true });
        await writeFile(path.join(dir, 'CHANGELOG.md'), changelog);
        const packageJson = { name, version: '0.0.0', ...manifests[name] };
        packages.push({ dir, relativeDir: path.relative(rootDir, dir), packageJson });
    }

    return new Workspace({ rootDir, packages });
}

describe('resolvePackages', () => {
    it('reads the previous version and changelog from the last release tag', async () => {
        const posted = '# @seedcord/core\n\n## 0.7.0-rc.0\n\n## 0.6.0\n';
        const workspace = await workspaceWith({ '@seedcord/core': posted });
        await tagRelease(workspace.rootDir, 'release-2026.12.24');
        // the version step deletes the rc section
        const changelog = '# @seedcord/core\n\n## 0.7.0\n\n## 0.6.0\n';
        await writeFile(path.join(workspace.rootDir, 'packages/core/CHANGELOG.md'), changelog);

        const [core] = await resolvePackages(
            workspace,
            [{ name: '@seedcord/core', version: '0.7.0' }],
            'release-2026.12.24'
        );

        expect(core).toEqual({
            name: '@seedcord/core',
            version: '0.7.0',
            previous: { version: '0.7.0-rc.0', changelog: posted },
            directory: 'packages/core',
            changelog
        });
    });

    it("doesn't set a previous version on a package's first release", async () => {
        const workspace = await workspaceWith({ '@seedcord/core': '# @seedcord/core\n\n## 0.7.0\n' });
        await tagRelease(workspace.rootDir, 'release-2026.12.24');
        const kitDir = path.join(workspace.rootDir, 'packages/kit');
        await mkdir(kitDir);
        await writeFile(path.join(kitDir, 'CHANGELOG.md'), '# @seedcord/kit\n\n## 0.1.0\n');
        const withKit = new Workspace({
            rootDir: workspace.rootDir,
            packages: [
                { dir: kitDir, relativeDir: 'packages/kit', packageJson: { name: '@seedcord/kit', version: '0.1.0' } }
            ]
        });

        const [kit] = await resolvePackages(
            withKit,
            [{ name: '@seedcord/kit', version: '0.1.0' }],
            'release-2026.12.24'
        );

        expect(kit).not.toHaveProperty('previous');
    });

    it('marks a package that ships a command and nothing to import', async () => {
        const workspace = await workspaceWith(
            { 'create-seedcord': '# create-seedcord\n\n## 0.4.0\n', seedcord: '# seedcord\n\n## 0.21.3\n' },
            {
                'create-seedcord': { bin: 'dist/index.js' },
                seedcord: { bin: 'dist/cli.js', exports: './dist/index.js' }
            }
        );

        const published = [
            { name: 'create-seedcord', version: '0.4.0' },
            { name: 'seedcord', version: '0.21.3' }
        ];
        const resolved = await resolvePackages(workspace, published, undefined);

        expect(resolved.map((pkg) => pkg.commandOnly)).toEqual([true, undefined]);
    });

    it('throws listing a package the workspace lacks', async () => {
        const workspace = await workspaceWith({});

        await expect(
            resolvePackages(workspace, [{ name: '@seedcord/nope', version: '1.0.0' }], undefined)
        ).rejects.toThrow(/@seedcord\/nope/);
    });
});
