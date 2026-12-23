import { describe, expect, it } from 'vite-plus/test';

import {
    isPrerelease,
    replacementVersion,
    servedPrerelease,
    servedStableVersions,
    stableLineHeads
} from '#src/versions';

import type { PackageIndexEntry } from '#remote/index-json';

const GATEWAY: PackageIndexEntry = {
    fullName: '@seedcord/gateway',
    latest: '0.7.1',
    stable: {
        latest: '0.7.1',
        latestByMinor: { '0.5': '0.5.1', '0.6': '0.6.2', '0.7': '0.7.1' },
        latestByMajor: { '0': '0.7.1' }
    },
    prerelease: { latest: '0.8.0-next.4' }
};

const PAST_ONE: PackageIndexEntry = {
    fullName: 'seedcord',
    latest: '4.3.1',
    stable: {
        latest: '4.3.1',
        latestByMinor: {
            '4.3': '4.3.1',
            '4.2': '4.2.0',
            '3.9': '3.9.0',
            '3.7': '3.7.1',
            '3.3': '3.3.9',
            '2.8': '2.8.0',
            '1.2': '1.2.0'
        },
        latestByMajor: { '4': '4.3.1', '3': '3.9.0', '2': '2.8.0', '1': '1.2.0' }
    },
    prerelease: null
};

const STILL_ZERO = {
    latestByMinor: { '0.21': '0.21.3', '0.20': '0.20.4', '0.19': '0.19.8', '0.18': '0.18.3' },
    latestByMajor: { '0': '0.21.3' }
};

describe('versions', () => {
    it('detects prereleases', () => {
        expect(isPrerelease('1.0.0')).toBe(false);
        expect(isPrerelease('1.0.0-next.1')).toBe(true);
        expect(isPrerelease('0.11.0-alpha.2')).toBe(true);
    });

    it('derives distinct stable line heads, deduped and descending', () => {
        expect(
            stableLineHeads({
                latestByMinor: { '0.2': '0.2.4', '0.10': '0.10.6', '0.9': '0.9.4' },
                latestByMajor: { '0': '0.10.6', '1': '1.3.2' }
            })
        ).toEqual(['1.3.2', '0.10.6', '0.9.4', '0.2.4']);
    });

    it('shows the newest release of every major from 1.0 on', () => {
        expect(servedStableVersions(PAST_ONE.stable ?? STILL_ZERO)).toEqual(['4.3.1', '3.9.0', '2.8.0', '1.2.0']);
    });

    it('shows the two newest minors of a 0.x package', () => {
        expect(servedStableVersions(STILL_ZERO)).toEqual(['0.21.3', '0.20.4']);
    });

    it('shows only the last 0.x minor next to the majors once a package reaches 1.0', () => {
        const justPastZero = {
            latestByMinor: { ...STILL_ZERO.latestByMinor, '1.0': '1.0.2' },
            latestByMajor: { '0': '0.21.3', '1': '1.0.2' }
        };

        expect(servedStableVersions(justPastZero)).toEqual(['1.0.2', '0.21.3']);
    });
});

const CORE: PackageIndexEntry = {
    fullName: '@seedcord/core',
    latest: '0.9.2',
    stable: { latest: '0.9.2', latestByMinor: { '0.9': '0.9.2' }, latestByMajor: { '0': '0.9.2' } },
    prerelease: { latest: '0.2.1-next.0' }
};

describe('servedPrerelease', () => {
    it('serves a prerelease newer than the stable release', () => {
        expect(servedPrerelease(GATEWAY)).toBe('0.8.0-next.4');
    });

    it('hides a prerelease once a newer stable release ships', () => {
        expect(servedPrerelease(CORE)).toBeNull();
    });

    it('serves the prerelease of a package without a stable release', () => {
        expect(servedPrerelease({ ...CORE, stable: null })).toBe('0.2.1-next.0');
    });
});

describe('replacementVersion', () => {
    it('moves a prerelease that a stable release passed to the newest of its major', () => {
        expect(replacementVersion(CORE, '0.2.1-next.0')).toBe('0.9.2');
    });

    it('moves a patch the index no longer lists to the newest patch of its minor', () => {
        expect(replacementVersion(GATEWAY, '0.6.0')).toBe('0.6.2');
        expect(replacementVersion(GATEWAY, '0.7.0')).toBe('0.7.1');
    });

    it('moves a version whose minor left the index to the newest of its major', () => {
        expect(replacementVersion(GATEWAY, '0.3.4')).toBe('0.7.1');
    });

    it('moves an older prerelease to the current one', () => {
        expect(replacementVersion(GATEWAY, '0.8.0-next.1')).toBe('0.8.0-next.4');
    });

    it('moves an older prerelease of the next patch to the current prerelease', () => {
        const entry: PackageIndexEntry = { ...GATEWAY, prerelease: { latest: '0.7.2-next.3' } };

        expect(replacementVersion(entry, '0.7.2-next.1')).toBe('0.7.2-next.3');
    });

    it('keeps a prerelease when only another major has anything newer', () => {
        const entry: PackageIndexEntry = {
            fullName: 'seedcord',
            latest: '1.8.0',
            stable: { latest: '1.8.0', latestByMinor: { '1.8': '1.8.0' }, latestByMajor: { '1': '1.8.0' } },
            prerelease: { latest: '2.0.0-next.1' }
        };

        expect(replacementVersion(entry, '1.9.0-next.1')).toBeNull();
    });

    it('moves a prerelease to its stable release once that ships', () => {
        expect(replacementVersion(GATEWAY, '0.7.0-next.3')).toBe('0.7.1');
    });

    it.each(['0.6.2', '0.7.1', '0.8.0-next.4'])('keeps %s because the docs still show it', (version) => {
        expect(replacementVersion(GATEWAY, version)).toBeNull();
    });

    it('moves a version from a minor the docs stopped showing to the newest of its major', () => {
        expect(replacementVersion(GATEWAY, '0.5.1')).toBe('0.7.1');
        expect(replacementVersion(GATEWAY, '0.5.0')).toBe('0.7.1');
    });

    it('moves an old minor to the newest release of its own major', () => {
        expect(replacementVersion(PAST_ONE, '4.2.0')).toBe('4.3.1');
        expect(replacementVersion(PAST_ONE, '3.3.9')).toBe('3.9.0');
    });

    // an index cached from before a release does not list the version that release shipped
    it('keeps a version newer than anything in the index', () => {
        expect(replacementVersion(GATEWAY, '0.7.2')).toBeNull();
        expect(replacementVersion(GATEWAY, '0.9.0')).toBeNull();
    });

    it('keeps a backport newer than the head of its own minor', () => {
        expect(replacementVersion(GATEWAY, '0.6.3')).toBeNull();
    });

    it.each(['latest', 'next', '0.7', 'v0.7.1', ''])('returns null for %j, which is not a full version', (version) => {
        expect(replacementVersion(GATEWAY, version)).toBeNull();
    });

    it('moves a post-1.0 version to the newest of its major', () => {
        const entry: PackageIndexEntry = {
            fullName: 'seedcord',
            latest: '2.1.0',
            stable: { latest: '2.1.0', latestByMinor: {}, latestByMajor: { '1': '1.4.2', '2': '2.1.0' } },
            prerelease: null
        };

        expect(replacementVersion(entry, '1.2.0')).toBe('1.4.2');
    });
});
