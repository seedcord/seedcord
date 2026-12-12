import { mkdir, mkdtempDisposable, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { describe, expect, it } from 'vite-plus/test';

import { publishSkipReason } from '#src/release/publishSkipReason';

const CHANGESET = "---\n'@seedcord/core': minor\n---\n\nAdded a thing.\n";

interface Fixture {
    branch: string;
    pre?: { mode: 'pre' | 'exit'; tag: string };
    pending?: string[];
    used?: string[];
}

async function skipReasonFor({ branch, pre, pending = [], used = [] }: Fixture): Promise<string | undefined> {
    await using root = await mkdtempDisposable(path.join(tmpdir(), 'publish-skip-'));
    const dir = path.join(root.path, '.changeset');
    await mkdir(path.join(dir, 'pre'), { recursive: true });
    await writeFile(path.join(dir, 'README.md'), '# changesets\n');
    if (pre) await writeFile(path.join(dir, 'pre.json'), JSON.stringify(pre));
    for (const id of pending) await writeFile(path.join(dir, `${id}.md`), CHANGESET);
    for (const id of used) await writeFile(path.join(dir, 'pre', `${id}.md`), CHANGESET);
    // await using deletes the folder when this function returns. publishSkipReason has to finish reading it first
    return await publishSkipReason(root.path, branch);
}

describe('publishSkipReason', () => {
    it('publishes a stable release from main and a prerelease from next', async () => {
        await expect(skipReasonFor({ branch: 'main' })).resolves.toBeUndefined();
        await expect(
            skipReasonFor({ branch: 'next', pre: { mode: 'pre', tag: 'rc' }, used: ['old'] })
        ).resolves.toBeUndefined();
    });

    it('skips while a changeset is pending', async () => {
        await expect(skipReasonFor({ branch: 'main', pending: ['one', 'two'] })).resolves.toBe(
            '2 changesets are pending. Run vp run cs:version and push the result.'
        );
    });

    it('counts the changesets that a prerelease used as pending after pre mode exits', async () => {
        await expect(
            skipReasonFor({ branch: 'main', pre: { mode: 'exit', tag: 'next' }, used: ['old'] })
        ).resolves.toBe('1 changeset is pending. Run vp run cs:version and push the result.');
    });

    it('skips a release on a branch other than its own', async () => {
        await expect(skipReasonFor({ branch: 'next' })).resolves.toBe(
            'A stable release publishes from main, and this run is on next.'
        );
        await expect(skipReasonFor({ branch: 'main', pre: { mode: 'pre', tag: 'rc' } })).resolves.toBe(
            'A release candidate publishes from next, and this run is on main.'
        );
        await expect(skipReasonFor({ branch: 'some-feature', pre: { mode: 'pre', tag: 'next' } })).resolves.toBe(
            'A next prerelease publishes from next, and this run is on some-feature.'
        );
    });

    it('refuses a pre tag without a release channel', async () => {
        await expect(skipReasonFor({ branch: 'next', pre: { mode: 'pre', tag: 'beta' } })).rejects.toThrow(
            "seedcord doesn't have a release channel for the beta prerelease."
        );
    });
});
