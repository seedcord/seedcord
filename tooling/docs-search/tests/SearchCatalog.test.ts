import { describe, expect, it } from 'vite-plus/test';

import { SearchCatalog } from '#src/SearchCatalog';

import type { SearchPackage } from '#src/types';

const seedcord: SearchPackage = {
    id: 'seedcord',
    label: 'seedcord',
    fullName: 'seedcord',
    latest: '1.0.0',
    prerelease: null
};
const logger: SearchPackage = {
    id: 'logger',
    label: 'logger',
    fullName: '@seedcord/logger',
    latest: '2.1.0',
    prerelease: '3.0.0-next.1'
};

const onSeedcord = { pkg: 'seedcord', version: '1.0.0' };

describe('SearchCatalog.targets', () => {
    it('searches the viewed package at its url version so older versions are searchable', () => {
        const catalog = new SearchCatalog([seedcord, logger]);
        expect(catalog.targets({ pkg: 'seedcord', version: '0.5.0' }, 'all', false)).toContainEqual({
            id: 'seedcord',
            version: '0.5.0'
        });
    });

    it('uses the latest head when the viewed version is unspecified', () => {
        const catalog = new SearchCatalog([logger]);
        expect(catalog.targets({ pkg: 'logger', version: null }, 'all', true)).toEqual([
            { id: 'logger', version: '2.1.0' }
        ]);
    });

    it('searches other packages at the head the pre-release toggle picks', () => {
        const catalog = new SearchCatalog([seedcord, logger]);
        expect(catalog.targets(onSeedcord, 'all', false)).toContainEqual({ id: 'logger', version: '2.1.0' });
        expect(catalog.targets(onSeedcord, 'all', true)).toContainEqual({ id: 'logger', version: '3.0.0-next.1' });
        expect(catalog.targets(null, 'all', true)).toEqual([
            { id: 'seedcord', version: '1.0.0' },
            { id: 'logger', version: '3.0.0-next.1' }
        ]);
    });

    it('falls back to the other channel when the toggled one is empty', () => {
        expect(new SearchCatalog([{ ...logger, latest: null }]).targets(onSeedcord, 'all', false)).toEqual([
            { id: 'logger', version: '3.0.0-next.1' }
        ]);
        expect(new SearchCatalog([{ ...logger, prerelease: null }]).targets(onSeedcord, 'all', true)).toEqual([
            { id: 'logger', version: '2.1.0' }
        ]);
    });

    it('skips a package with nothing in either channel', () => {
        const catalog = new SearchCatalog([seedcord, { ...logger, latest: null, prerelease: null }]);
        expect(catalog.targets(onSeedcord, 'all', false)).toEqual([{ id: 'seedcord', version: '1.0.0' }]);
    });

    it('limits the search to the scoped package', () => {
        const catalog = new SearchCatalog([seedcord, logger]);
        expect(catalog.targets(onSeedcord, 'logger', false)).toEqual([{ id: 'logger', version: '2.1.0' }]);
    });
});

describe('SearchCatalog.hasPrerelease', () => {
    it('is true once any package has a live pre-release', () => {
        expect(new SearchCatalog([seedcord, logger]).hasPrerelease).toBe(true);
    });

    it("is false when every package's newest version is on /latest/", () => {
        expect(new SearchCatalog([seedcord]).hasPrerelease).toBe(false);
    });
});
