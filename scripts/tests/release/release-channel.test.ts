import { describe, expect, it } from 'vite-plus/test';

import { ReleaseChannel } from '#src/release/ReleaseChannel';

describe('ReleaseChannel', () => {
    it('moves next to a stable version from main, removes rc, and gets a GitHub release', () => {
        const channel = ReleaseChannel.of('1.0.0');

        expect(channel.branch).toBe('main');
        expect(channel.tags).toEqual({ move: ['next'], remove: ['rc'] });
        expect(channel.githubRelease).toBe(true);
    });

    it('points both latest and next at a release candidate from next, with a GitHub release', () => {
        const channel = ReleaseChannel.of('1.0.0-rc.2');

        expect(channel.branch).toBe('next');
        expect(channel.tags).toEqual({ move: ['latest', 'next'], remove: [] });
        expect(channel.githubRelease).toBe(true);
    });

    it("doesn't change tags or make a GitHub release for a next prerelease", () => {
        const channel = ReleaseChannel.of('0.9.0-next.0');

        expect(channel.branch).toBe('next');
        expect(channel.tags).toEqual({ move: [], remove: [] });
        expect(channel.githubRelease).toBe(false);
    });

    it('finds the channel of a version from its pre tag', () => {
        expect(ReleaseChannel.forPreTag(undefined)).toBe(ReleaseChannel.of('1.0.0'));
        expect(ReleaseChannel.forPreTag('rc')).toBe(ReleaseChannel.of('1.0.0-rc.0'));
    });

    it('refuses a prerelease without a channel, and a string that is not a version', () => {
        const missing =
            "seedcord doesn't have a release channel for the beta prerelease. Add one in scripts/src/release/ReleaseChannel.ts.";

        expect(() => ReleaseChannel.forPreTag('beta')).toThrow(missing);
        expect(() => ReleaseChannel.of('1.0.0-beta.1')).toThrow(missing);
        expect(() => ReleaseChannel.of('latest')).toThrow("latest isn't a semver version.");
    });
});
