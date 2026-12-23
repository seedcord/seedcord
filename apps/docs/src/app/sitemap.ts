import { loadDocsCatalog } from '#lib/docs/catalog';
import { canonicalUrl, latestPackagePath } from '#lib/site';

import type { MetadataRoute } from 'next';

export const dynamic = 'force-static';

// symbol pages are missing here because DocsPage marks them noindex
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
    const catalog = await loadDocsCatalog();
    return [
        { url: canonicalUrl('/') },
        ...catalog.map((entry) => ({ url: canonicalUrl(latestPackagePath(entry.manifestName)) }))
    ];
}
