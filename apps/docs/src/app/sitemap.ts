import { docsRoutes } from '#lib/docs/DocsRoute';
import { canonicalUrl } from '#lib/site';

import type { MetadataRoute } from 'next';

export const dynamic = 'force-static';

// a versioned page has a canonical pointing to its latest url
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
    const routes = await docsRoutes();
    return routes.reduce<MetadataRoute.Sitemap>(
        (entries, route) => {
            if (route.isLatest) entries.push({ url: canonicalUrl(route.path) });
            return entries;
        },
        [{ url: canonicalUrl('/') }]
    );
}
