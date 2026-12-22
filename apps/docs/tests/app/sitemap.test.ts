import { describe, expect, it, vi } from 'vite-plus/test';

import type { PackageCatalogEntry } from '#lib/docs/types';

// the sitemap reads only manifestName
const PACKAGES = [{ manifestName: '@seedcord/gateway' }, { manifestName: 'seedcord' }] as PackageCatalogEntry[];

vi.mock('#lib/docs/catalog', async (importOriginal) => ({
    ...(await importOriginal<typeof import('#lib/docs/catalog')>()),
    loadDocsCatalog: () => Promise.resolve(PACKAGES)
}));

const { default: sitemap } = await import('#src/app/sitemap');

describe('sitemap', () => {
    it('lists the page at /docs and the latest overview of each package', async () => {
        const entries = await sitemap();

        expect(entries.map((entry) => entry.url)).toEqual([
            'https://seedcord.org/docs',
            'https://seedcord.org/docs/packages/gateway/latest',
            'https://seedcord.org/docs/packages/seedcord/latest'
        ]);
    });
});
