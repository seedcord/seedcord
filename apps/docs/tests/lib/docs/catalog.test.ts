import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import type { NavigationCategory, PackageCatalogEntry, PackageVersionCatalog } from '#lib/docs/types';
import type { PackageIndexEntry } from '@seedcord/docs-engine';

const { engineStub } = vi.hoisted(() => ({
    engineStub: {
        ready: vi.fn<() => Promise<void>>(),
        listPackages: vi.fn<() => Promise<{ folder: string; fullName: string }[]>>(),
        getEntry: vi.fn<(folder: string) => Promise<PackageIndexEntry | null>>()
    }
}));

vi.mock('#lib/docs/engine', () => ({
    getDocsEngine: () => Promise.resolve(engineStub)
}));
vi.mock('@seedcord/docs-engine', async (importOriginal) => ({
    ...(await importOriginal<typeof import('@seedcord/docs-engine')>()),
    formatVersionLabel: (v: string) => v
}));

const { findCatalogVersion, loadDocsCatalog, servedAtLatest, withVersion } = await import('#lib/docs/catalog');

function makeVersion(
    id: string,
    opts: { isLatest?: boolean; channel?: 'stable' | 'prerelease'; badge?: PackageVersionCatalog['badge'] } = {}
): PackageVersionCatalog {
    return {
        id,
        label: id,
        basePath: `/pkg/${id}`,
        isLatest: opts.isLatest ?? false,
        badge: opts.badge ?? null,
        channel: opts.channel ?? 'stable',
        categories: []
    };
}

function makeEntry(versions: PackageVersionCatalog[]): PackageCatalogEntry {
    return {
        id: 'seedcord',
        manifestName: 'seedcord',
        label: 'seedcord',
        description: 'desc',
        workspace: 'packages',
        symbolCounts: new Map(),
        versions
    };
}

describe('findCatalogVersion', () => {
    it('returns undefined for an entry without versions', () => {
        const entry = makeEntry([]);
        expect(findCatalogVersion(entry, 'latest')).toBeUndefined();
        expect(findCatalogVersion(entry, '1.0.0')).toBeUndefined();
    });

    it('returns the matching version for an exact id', () => {
        const v1 = makeVersion('1.2.3');
        const v2 = makeVersion('2.0.0');
        const entry = makeEntry([v1, v2]);
        expect(findCatalogVersion(entry, '1.2.3')).toBe(v1);
        expect(findCatalogVersion(entry, '2.0.0')).toBe(v2);
    });

    it('returns undefined for an unknown id', () => {
        const entry = makeEntry([makeVersion('1.0.0'), makeVersion('2.0.0')]);
        expect(findCatalogVersion(entry, '9.9.9')).toBeUndefined();
    });

    it("resolves 'latest' to the version flagged isLatest", () => {
        const older = makeVersion('1.0.0');
        const newest = makeVersion('2.0.0', { isLatest: true });
        const entry = makeEntry([newest, older]);
        expect(findCatalogVersion(entry, 'latest')).toBe(newest);
    });

    it("falls back to the first version for 'latest' when none is flagged (prerelease-only)", () => {
        const pre = makeVersion('1.0.0-next.1', { channel: 'prerelease' });
        const entry = makeEntry([pre]);
        expect(findCatalogVersion(entry, 'latest')).toBe(pre);
    });
});

describe('loadDocsCatalog version badges', () => {
    it("gives the /latest/ version the 'latest' badge and any other prerelease the 'next' badge", async () => {
        const prereleaseOnly: PackageIndexEntry = {
            fullName: '@seedcord/gateway',
            latest: '0.11.0-next.0',
            stable: null,
            prerelease: { latest: '0.11.0-next.0' }
        };
        const stableAndPre: PackageIndexEntry = {
            fullName: '@seedcord/utils',
            latest: '1.2.0',
            stable: { latest: '1.2.0', latestByMinor: { '1.2': '1.2.0' }, latestByMajor: { '1': '1.2.0' } },
            prerelease: { latest: '2.0.0-next.0' }
        };
        const entries: Record<string, PackageIndexEntry> = { gateway: prereleaseOnly, utils: stableAndPre };

        engineStub.ready.mockResolvedValue(undefined);
        engineStub.listPackages.mockResolvedValue([
            { folder: 'gateway', fullName: '@seedcord/gateway' },
            { folder: 'utils', fullName: '@seedcord/utils' }
        ]);
        engineStub.getEntry.mockImplementation((folder) => Promise.resolve(entries[folder] ?? null));

        const catalog = await loadDocsCatalog();
        const gateway = catalog.find((entry) => entry.manifestName === '@seedcord/gateway');
        const utils = catalog.find((entry) => entry.manifestName === '@seedcord/utils');

        expect(gateway?.versions).toHaveLength(1);
        expect(gateway?.versions[0]).toMatchObject({
            id: '0.11.0-next.0',
            channel: 'prerelease',
            isLatest: true,
            badge: 'latest'
        });

        const stableHead = utils?.versions.find((version) => version.id === '1.2.0');
        const preHead = utils?.versions.find((version) => version.id === '2.0.0-next.0');
        expect(stableHead).toMatchObject({ channel: 'stable', isLatest: true, badge: 'latest' });
        expect(preHead).toMatchObject({ channel: 'prerelease', isLatest: false, badge: 'next' });
    });

    it('serves a release candidate at /latest/ once npm tags it latest', async () => {
        const candidate: PackageIndexEntry = {
            fullName: '@seedcord/core',
            latest: '1.0.0-rc.0',
            stable: { latest: '0.15.0', latestByMinor: { '0.15': '0.15.0' }, latestByMajor: { '0': '0.15.0' } },
            prerelease: { latest: '1.0.0-rc.0' }
        };
        engineStub.ready.mockResolvedValue(undefined);
        engineStub.listPackages.mockResolvedValue([{ folder: 'core', fullName: '@seedcord/core' }]);
        engineStub.getEntry.mockResolvedValue(candidate);

        const [core] = await loadDocsCatalog();

        expect(core && findCatalogVersion(core, 'latest')).toMatchObject({ id: '1.0.0-rc.0', badge: 'latest' });
        expect(core?.versions.find((version) => version.id === '0.15.0')).toMatchObject({
            isLatest: false,
            badge: null
        });
    });

    it("doesn't list a prerelease that a newer stable release passed", async () => {
        const passed: PackageIndexEntry = {
            fullName: '@seedcord/core',
            latest: '0.9.2',
            stable: { latest: '0.9.2', latestByMinor: { '0.9': '0.9.2' }, latestByMajor: { '0': '0.9.2' } },
            prerelease: { latest: '0.2.1-next.0' }
        };
        engineStub.ready.mockResolvedValue(undefined);
        engineStub.listPackages.mockResolvedValue([{ folder: 'core', fullName: '@seedcord/core' }]);
        engineStub.getEntry.mockResolvedValue(passed);

        const [core] = await loadDocsCatalog();

        expect(core?.versions.map((version) => version.id)).toEqual(['0.9.2']);
    });

    it('lists the current minor and the one before it', async () => {
        const threeLines: PackageIndexEntry = {
            fullName: '@seedcord/core',
            latest: '0.9.2',
            stable: {
                latest: '0.9.2',
                latestByMinor: { '0.7': '0.7.0', '0.8': '0.8.0', '0.9': '0.9.2' },
                latestByMajor: { '0': '0.9.2' }
            },
            prerelease: null
        };
        engineStub.ready.mockResolvedValue(undefined);
        engineStub.listPackages.mockResolvedValue([{ folder: 'core', fullName: '@seedcord/core' }]);
        engineStub.getEntry.mockResolvedValue(threeLines);

        const [core] = await loadDocsCatalog();

        expect(core?.versions.map((version) => version.id)).toEqual(['0.9.2', '0.8.0']);
    });
});

describe('loadDocsCatalog descriptions', () => {
    it('uses the index description when present and falls back to a generic line otherwise', async () => {
        const stable = { latest: '1.0.0', latestByMinor: { '1.0': '1.0.0' }, latestByMajor: { '1': '1.0.0' } };
        const withDesc: PackageIndexEntry = {
            fullName: '@seedcord/utils',
            latest: '1.0.0',
            stable,
            prerelease: null,
            description: 'Utility helpers for seedcord packages.'
        };
        const noDesc: PackageIndexEntry = { fullName: '@seedcord/gateway', latest: '1.0.0', stable, prerelease: null };
        const entries: Record<string, PackageIndexEntry> = { utils: withDesc, gateway: noDesc };

        engineStub.ready.mockResolvedValue(undefined);
        engineStub.listPackages.mockResolvedValue([
            { folder: 'utils', fullName: '@seedcord/utils' },
            { folder: 'gateway', fullName: '@seedcord/gateway' }
        ]);
        engineStub.getEntry.mockImplementation((folder) => Promise.resolve(entries[folder] ?? null));

        const catalog = await loadDocsCatalog();
        expect(catalog.find((entry) => entry.manifestName === '@seedcord/utils')?.description).toBe(
            'Utility helpers for seedcord packages.'
        );
        expect(catalog.find((entry) => entry.manifestName === '@seedcord/gateway')?.description).toBe(
            'Reference documentation for gateway.'
        );
    });
});

describe('loadDocsCatalog package filter', () => {
    afterEach(() => {
        vi.unstubAllEnvs();
    });

    it('keeps only the packages DOCS_PACKAGES lists', async () => {
        const stable = { latest: '1.0.0', latestByMinor: { '1.0': '1.0.0' }, latestByMajor: { '1': '1.0.0' } };
        const packages = ['@seedcord/utils', '@seedcord/gateway', '@seedcord/http'];
        engineStub.ready.mockResolvedValue(undefined);
        engineStub.listPackages.mockResolvedValue(
            packages.map((fullName) => ({ folder: fullName.slice('@seedcord/'.length), fullName }))
        );
        engineStub.getEntry.mockImplementation((folder) =>
            Promise.resolve({ fullName: `@seedcord/${folder}`, latest: '1.0.0', stable, prerelease: null })
        );

        vi.stubEnv('DOCS_PACKAGES', 'utils, http');

        const catalog = await loadDocsCatalog();

        expect(catalog.map((entry) => entry.id)).toEqual(['http', 'utils']);
    });
});

describe('withVersion', () => {
    const categories: NavigationCategory[] = [{ id: 'classes', title: 'Classes', tone: 'class', items: [] }];
    const filled = { ...makeVersion('1.0.0', { isLatest: true }), categories };

    it("swaps in only the matching (package, version) and doesn't fill the rest", () => {
        const catalog = [makeEntry([makeVersion('1.0.0', { isLatest: true }), makeVersion('0.9.0')])];

        const [entry] = withVersion(catalog, 'seedcord', filled);
        expect(entry?.versions.find((version) => version.id === '1.0.0')?.categories).toEqual(categories);
        expect(entry?.versions.find((version) => version.id === '0.9.0')?.categories).toEqual([]);
    });

    it('returns entries unchanged when the package id does not match', () => {
        const catalog = [makeEntry([makeVersion('1.0.0', { isLatest: true })])];
        expect(withVersion(catalog, 'other', filled)).toEqual(catalog);
    });
});

describe('servedAtLatest', () => {
    it('moves the overview link under latest', () => {
        const head = { ...makeVersion('1.0.0', { isLatest: true }), basePath: '/packages/seedcord/1.0.0' };

        expect(servedAtLatest(head, 'seedcord').basePath).toBe('/packages/seedcord/latest');
    });
});
