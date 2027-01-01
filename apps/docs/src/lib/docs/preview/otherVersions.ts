import { memoize } from 'es-toolkit/function/memoize';

import { ActiveVersion } from '#lib/docs/ActiveVersion';
import { newDocsEngine } from '#lib/docs/engine';
import { entityPagePath } from '#lib/docs/entityJsonLd';
import { latestPackagePath } from '#lib/site';

import type { CatalogContext } from '#lib/docs/catalog';
import type { ResolvedEntity } from '#lib/docs/resolveEntity';
import type { PackageVersionCatalog } from '#lib/docs/types';

/** The page of one version that shows the same package or symbol as the page being built. */
export interface VersionPage {
    version: PackageVersionCatalog;
    path: string;
}

const pagePathsOf = memoize(
    async ({ entry, version }: CatalogContext): Promise<ReadonlySet<string>> => {
        // makes a new engine because opening a version on the page's engine would change the version that the page reads
        const active = await ActiveVersion.open(newDocsEngine(), entry.id, version.id);
        return new Set(active?.pages.map(({ href }) => href));
    },
    { getCacheKey: ({ entry, version }) => `${entry.id}@${version.id}` }
);

// moves the latest version to the front because the catalog lists a prerelease last
function otherVersions({ entry, version }: CatalogContext): PackageVersionCatalog[] {
    return entry.versions.filter(({ id }) => id !== version.id).sort((a, b) => Number(b.isLatest) - Number(a.isLatest));
}

export function otherPackageVersions(context: CatalogContext): VersionPage[] {
    return otherVersions(context).map((version) => ({
        version,
        path: version.isLatest ? latestPackagePath(context.entry.manifestName) : version.basePath
    }));
}

/** `latestPath` is undefined when the latest version doesn't have this symbol. */
export async function otherSymbolVersions(
    resolved: ResolvedEntity,
    latestPath: string | undefined
): Promise<VersionPage[]> {
    const { entry, segments } = resolved;
    const pages = await Promise.all(
        otherVersions(resolved).map(async (version): Promise<VersionPage[]> => {
            if (version.isLatest) return latestPath === undefined ? [] : [{ version, path: latestPath }];

            const path = entityPagePath(entry.manifestName, version.id, segments);
            const paths = await pagePathsOf({ entry, version });
            return paths.has(path) ? [{ version, path }] : [];
        })
    );
    return pages.flat();
}
