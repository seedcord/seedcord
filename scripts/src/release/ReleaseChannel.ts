import { getPrerelease } from 'verkit';

interface TagChanges {
    readonly move: readonly string[];
    readonly remove: readonly string[];
}

export class ReleaseChannel {
    private static readonly stable = new ReleaseChannel(
        'A stable release',
        'main',
        // rc keeps pointing at the last release candidate otherwise
        { move: ['next'], remove: ['rc'] },
        true
    );

    // one key serves both lookups because changesets uses the pre tag as the prerelease id of each version
    private static readonly prereleases = new Map([
        ['rc', new ReleaseChannel('A release candidate', 'next', { move: ['latest', 'next'], remove: [] }, true)],
        // changesets already publishes each next prerelease under the next tag
        ['next', new ReleaseChannel('A next prerelease', 'next', { move: [], remove: [] }, false)]
    ]);

    static of(version: string): ReleaseChannel {
        const prerelease = getPrerelease(version);
        if (prerelease === null) throw new Error(`${version} isn't a semver version.`);

        const [id] = prerelease;
        return ReleaseChannel.forPreTag(id === undefined ? undefined : String(id));
    }

    static forPreTag(tag: string | undefined): ReleaseChannel {
        if (tag === undefined) return ReleaseChannel.stable;

        const channel = ReleaseChannel.prereleases.get(tag);
        if (channel === undefined) {
            throw new Error(
                `seedcord doesn't have a release channel for the ${tag} prerelease. Add one in scripts/src/release/ReleaseChannel.ts.`
            );
        }
        return channel;
    }

    private constructor(
        readonly label: string,
        readonly branch: 'main' | 'next',
        readonly tags: TagChanges,
        readonly githubRelease: boolean
    ) {}
}
