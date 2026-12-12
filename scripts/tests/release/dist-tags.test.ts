import { describe, expect, it } from 'vite-plus/test';

import { DistTags } from '#src/release/DistTags';

function fakeNpm(tags: Record<string, string> = {}): {
    calls: string[][];
    npm: (...args: string[]) => Promise<string>;
} {
    const calls: string[][] = [];
    const npm = (...args: string[]): Promise<string> => {
        calls.push(args);
        return Promise.resolve(args[0] === 'view' ? JSON.stringify(tags) : '');
    };
    return { calls, npm };
}

describe('DistTags', () => {
    it('moves next to a stable version and removes the rc tag it still has', async () => {
        const { calls, npm } = fakeNpm({ latest: '1.0.0', next: '1.0.0-rc.3', rc: '1.0.0-rc.3' });

        await new DistTags(npm).update({ name: 'seedcord', version: '1.0.0' }, { dryRun: false });

        expect(calls).toEqual([
            ['view', 'seedcord', 'dist-tags', '--json'],
            ['dist-tag', 'add', 'seedcord@1.0.0', 'next'],
            ['dist-tag', 'rm', 'seedcord', 'rc']
        ]);
    });

    it("doesn't remove rc from a package that never had one", async () => {
        const { calls, npm } = fakeNpm({ latest: '3.0.2', next: '3.0.2' });

        await new DistTags(npm).update({ name: '@seedcord/tsconfig', version: '3.0.2' }, { dryRun: false });

        expect(calls).toEqual([
            ['view', '@seedcord/tsconfig', 'dist-tags', '--json'],
            ['dist-tag', 'add', '@seedcord/tsconfig@3.0.2', 'next']
        ]);
    });

    it('moves latest and next to a release candidate without reading its tags', async () => {
        const { calls, npm } = fakeNpm();

        await new DistTags(npm).update({ name: 'seedcord', version: '1.0.0-rc.2' }, { dryRun: false });

        expect(calls).toEqual([
            ['dist-tag', 'add', 'seedcord@1.0.0-rc.2', 'latest'],
            ['dist-tag', 'add', 'seedcord@1.0.0-rc.2', 'next']
        ]);
    });

    it("doesn't touch the tags of a next prerelease", async () => {
        const { calls, npm } = fakeNpm();

        const changes = await new DistTags(npm).update(
            { name: 'seedcord', version: '0.26.0-next.0' },
            { dryRun: false }
        );

        expect(changes).toEqual([]);
        expect(calls).toEqual([]);
    });

    it('reads the tags on a dry run and returns the changes without making them', async () => {
        const { calls, npm } = fakeNpm({ rc: '1.0.0-rc.3' });

        const changes = await new DistTags(npm).update({ name: 'seedcord', version: '1.0.0' }, { dryRun: true });

        expect(changes).toEqual([
            ['add', 'seedcord@1.0.0', 'next'],
            ['rm', 'seedcord', 'rc']
        ]);
        expect(calls).toEqual([['view', 'seedcord', 'dist-tags', '--json']]);
    });
});
