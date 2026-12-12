import { mkdir, mkdtempDisposable, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { describe, expect, it } from 'vite-plus/test';

import { ReleaseGate } from '#src/release/ReleaseGate';

const CHANGESET = "---\n'@seedcord/core': minor\n---\n\nAdded a thing.\n";

interface Fixture {
    pre?: { mode: 'pre' | 'exit'; tag: string };
    pending?: string[];
    used?: string[];
}

async function gateFor(root: string, { pre, pending = [], used = [] }: Fixture): Promise<ReleaseGate> {
    const dir = path.join(root, '.changeset');
    await mkdir(path.join(dir, 'pre'), { recursive: true });
    await writeFile(path.join(dir, 'README.md'), '# changesets\n');
    if (pre) await writeFile(path.join(dir, 'pre.json'), JSON.stringify(pre));
    for (const id of pending) await writeFile(path.join(dir, `${id}.md`), CHANGESET);
    for (const id of used) await writeFile(path.join(dir, 'pre', `${id}.md`), CHANGESET);
    return ReleaseGate.read(root);
}

describe('ReleaseGate', () => {
    it('skips the publish on any branch while a changeset is pending', async () => {
        await using dir = await mkdtempDisposable(path.join(tmpdir(), 'release-gate-'));
        const gate = await gateFor(dir.path, { pending: ['one', 'two'] });

        expect(gate.skipReason('main')).toBe('2 changesets are pending. Run vp run cs:version and push the result.');
    });

    it('publishes a stable release from main, moves next to it, and removes the rc tag', async () => {
        await using dir = await mkdtempDisposable(path.join(tmpdir(), 'release-gate-'));
        const gate = await gateFor(dir.path, {});

        expect(gate.skipReason('main')).toBeUndefined();
        expect(gate.tags).toEqual({ move: ['next'], remove: ['rc'] });
        expect(gate.githubRelease).toBe(true);
    });

    it('counts the changesets that a prerelease used as pending after pre mode exits', async () => {
        await using dir = await mkdtempDisposable(path.join(tmpdir(), 'release-gate-'));
        const gate = await gateFor(dir.path, { pre: { mode: 'exit', tag: 'next' }, used: ['old'] });

        expect(gate.skipReason('main')).toBe('1 changeset is pending. Run vp run cs:version and push the result.');
    });

    it('skips the publish on next without pre mode', async () => {
        await using dir = await mkdtempDisposable(path.join(tmpdir(), 'release-gate-'));
        const gate = await gateFor(dir.path, {});

        expect(gate.skipReason('next')).toBe("next isn't in changesets pre mode. Run vp run cs:enter on next.");
    });

    it('publishes a next prerelease without moving a tag or making a GitHub release', async () => {
        await using dir = await mkdtempDisposable(path.join(tmpdir(), 'release-gate-'));
        const gate = await gateFor(dir.path, { pre: { mode: 'pre', tag: 'next' }, used: ['old'] });

        expect(gate.skipReason('next')).toBeUndefined();
        expect(gate.tags).toEqual({ move: [], remove: [] });
        expect(gate.githubRelease).toBe(false);
    });

    it('moves latest and next to a release candidate and makes a GitHub release', async () => {
        await using dir = await mkdtempDisposable(path.join(tmpdir(), 'release-gate-'));
        const gate = await gateFor(dir.path, { pre: { mode: 'pre', tag: 'rc' } });

        expect(gate.tags).toEqual({ move: ['latest', 'next'], remove: [] });
        expect(gate.githubRelease).toBe(true);
    });

    it('refuses a pre tag without a channel', async () => {
        await using dir = await mkdtempDisposable(path.join(tmpdir(), 'release-gate-'));
        const gate = await gateFor(dir.path, { pre: { mode: 'pre', tag: 'beta' } });

        expect(() => gate.tags).toThrow(
            ".changeset/pre.json has the tag beta, and ReleaseGate doesn't know what to do after it publishes. Add beta to CHANNELS in scripts/src/release/ReleaseGate.ts."
        );
    });
});
