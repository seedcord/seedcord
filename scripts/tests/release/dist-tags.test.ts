import { describe, expect, it } from 'vite-plus/test';

import { DistTags } from '#src/release/DistTags';

// one package's tags on a registry. npm dist-tag add and rm change them like the real registry does
function registry(initial: Record<string, string>): {
    tags: Map<string, string>;
    npm: (...args: string[]) => Promise<string>;
} {
    const tags = new Map(Object.entries(initial));
    const npm = async (...args: string[]): Promise<string> => {
        await Promise.resolve();
        const [command, action, spec = '', tag = ''] = args;
        if (command === 'view') return JSON.stringify(Object.fromEntries(tags));
        if (action === 'add') tags.set(tag, spec.slice(spec.lastIndexOf('@') + 1));
        else if (action === 'rm') tags.delete(tag);
        return '';
    };
    return { tags, npm };
}

describe('DistTags', () => {
    it('moves next to a stable version and removes the rc tag it still has', async () => {
        const { tags, npm } = registry({ latest: '1.0.0', next: '1.0.0-rc.3', rc: '1.0.0-rc.3' });

        await new DistTags(npm).update({ name: 'seedcord', version: '1.0.0' }, { dryRun: false });

        expect(Object.fromEntries(tags)).toEqual({ latest: '1.0.0', next: '1.0.0' });
    });

    it("skips removing the rc tag when the package doesn't have one", async () => {
        const { tags, npm } = registry({ latest: '3.0.2', next: '3.0.2-next.0' });

        const changes = await new DistTags(npm).update(
            { name: '@seedcord/tsconfig', version: '3.0.2' },
            { dryRun: false }
        );

        expect(changes).toEqual([['add', '@seedcord/tsconfig@3.0.2', 'next']]);
        expect(Object.fromEntries(tags)).toEqual({ latest: '3.0.2', next: '3.0.2' });
    });

    it('points both latest and next at a release candidate', async () => {
        const { tags, npm } = registry({ latest: '0.25.1', next: '0.25.0-next.3', rc: '1.0.0-rc.2' });

        await new DistTags(npm).update({ name: 'seedcord', version: '1.0.0-rc.2' }, { dryRun: false });

        expect(Object.fromEntries(tags)).toEqual({ latest: '1.0.0-rc.2', next: '1.0.0-rc.2', rc: '1.0.0-rc.2' });
    });

    it("doesn't touch the tags of a next prerelease", async () => {
        const { tags, npm } = registry({ latest: '0.25.1', next: '0.26.0-next.0' });

        const changes = await new DistTags(npm).update(
            { name: 'seedcord', version: '0.26.0-next.0' },
            { dryRun: false }
        );

        expect(changes).toEqual([]);
        expect(Object.fromEntries(tags)).toEqual({ latest: '0.25.1', next: '0.26.0-next.0' });
    });

    it('returns the changes of a dry run without making them', async () => {
        const { tags, npm } = registry({ latest: '1.0.0', rc: '1.0.0-rc.3' });

        const changes = await new DistTags(npm).update({ name: 'seedcord', version: '1.0.0' }, { dryRun: true });

        expect(changes).toEqual([
            ['add', 'seedcord@1.0.0', 'next'],
            ['rm', 'seedcord', 'rc']
        ]);
        expect(Object.fromEntries(tags)).toEqual({ latest: '1.0.0', rc: '1.0.0-rc.3' });
    });

    it('rejects when npm fails to change a tag', async () => {
        const npm = async (...args: string[]): Promise<string> => {
            await Promise.resolve();
            throw new Error(`npm ${args.join(' ')} failed with E403`);
        };

        await expect(
            new DistTags(npm).update({ name: 'seedcord', version: '1.0.0-rc.2' }, { dryRun: false })
        ).rejects.toThrow('npm dist-tag add seedcord@1.0.0-rc.2 latest failed with E403');
    });
});
