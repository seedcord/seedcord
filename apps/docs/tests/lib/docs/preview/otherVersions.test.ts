import { DocKind } from '@seedcord/docs-search';
import { describe, expect, it, vi } from 'vite-plus/test';

import { docNode, fixtureEngine } from '#tests/fixtures/docsEngine';

import type { ResolvedEntity } from '#lib/docs/resolveEntity';
import type { PackageVersionCatalog } from '#lib/docs/types';
import type { FixtureVersion } from '#tests/fixtures/docsEngine';

const withClasses = (version: string, ...names: string[]): FixtureVersion => ({
    version,
    nodes: (pkg) => names.map((name) => docNode(pkg, name, { kind: DocKind.Class }))
});

const VERSIONS = [withClasses('0.9.2', 'Bus', 'Kv'), withClasses('0.8.0', 'Bus', 'Kv'), withClasses('0.7.0', 'Bus')];

vi.mock('#lib/docs/engine', () => ({ newDocsEngine: () => fixtureEngine('core', '@seedcord/core', VERSIONS) }));

const { otherSymbolVersions } = await import('#lib/docs/preview/otherVersions');

const [LATEST, MIDDLE, OLDEST] = VERSIONS.map(({ version: id }, at) => ({
    id,
    label: `v${id}`,
    basePath: `/packages/core/${id}`,
    isLatest: at === 0
}));

function classPage(name: string, version: object | undefined): ResolvedEntity {
    // justified: the version lookup reads only these fields
    return {
        entry: { id: 'core', manifestName: '@seedcord/core', versions: [MIDDLE, OLDEST, LATEST] },
        version: version as PackageVersionCatalog,
        segments: ['classes', name]
    } as unknown as ResolvedEntity;
}

async function paths(page: ResolvedEntity, latestPath?: string): Promise<string[]> {
    const pages = await otherSymbolVersions(page, latestPath);
    return pages.map(({ path }) => path);
}

describe('otherSymbolVersions', () => {
    it('lists only the versions that have the symbol', async () => {
        expect(await paths(classPage('bus', LATEST))).toEqual([
            '/packages/core/0.8.0/classes/bus',
            '/packages/core/0.7.0/classes/bus'
        ]);
        expect(await paths(classPage('kv', LATEST))).toEqual(['/packages/core/0.8.0/classes/kv']);
    });

    it('puts the latest version first when it still has the symbol', async () => {
        const latestPath = '/packages/core/latest/classes/bus';

        expect(await paths(classPage('bus', OLDEST), latestPath)).toEqual([
            latestPath,
            '/packages/core/0.8.0/classes/bus'
        ]);
        expect(await paths(classPage('bus', OLDEST))).toEqual(['/packages/core/0.8.0/classes/bus']);
    });
});
