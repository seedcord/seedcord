import { PackageOverviewTabs } from '#components/docs/PackageOverviewTabs';
import { PackageVersionOverview } from '#components/docs/PackageVersionOverview';
import { ReadmeBlock } from '#components/docs/ReadmeBlock';
import { loadActiveVersion } from '#lib/docs/ActiveVersion';
import { DocsPage } from '#lib/docs/DocsPage';
import { PreviewCard } from '@seedcord/ui/cards/LinkPreview';
import { ComponentEmbed } from 'discord-component-embed/react';
import { getCatalogContext } from '#lib/docs/pageContext';
import { GuideLinks } from '#lib/docs/preview/GuideLinks';
import { packagePreview } from '#lib/docs/preview/linkPreview';
import { otherPackageVersions } from '#lib/docs/preview/otherVersions';
import { renderReadme } from '#lib/docs/renderReadme';

import type { PageParams } from '#lib/docs/pageContext';
import type { Metadata } from 'next';
import type { ReactElement } from 'react';

export const dynamic = 'force-static';
export { overviewParams as generateStaticParams } from '#lib/docs/DocsRoute';

export async function generateMetadata({ params }: { params: Promise<PageParams> }): Promise<Metadata> {
    const { entry, version } = await getCatalogContext(await params);
    return DocsPage.forPackage(entry, version).metadata();
}

async function PackageOverviewPage({ params }: { params: Promise<PageParams> }): Promise<ReactElement> {
    const context = await getCatalogContext(await params);
    const { entry, version, versionSegment } = context;

    const [active, guideLinks] = await Promise.all([loadActiveVersion(entry.id, versionSegment), GuideLinks.load()]);
    const readme = active?.readme ?? '';
    const readmeHtml = readme === '' ? null : await renderReadme(readme, active?.folderUrl);

    const categories = active?.categories ?? [];
    const card = packagePreview({
        entry,
        version,
        versionCategories: categories,
        folderUrl: active?.folderUrl,
        readme,
        guideLinks: guideLinks.forReadme(readme),
        otherVersions: otherPackageVersions(context)
    });

    return (
        <>
            <ComponentEmbed>
                <PreviewCard {...card} />
            </ComponentEmbed>
            <PackageOverviewTabs
                title={entry.label}
                version={version.label}
                changelogHref={active?.changelogUrl ?? null}
                readme={readmeHtml ? <ReadmeBlock html={readmeHtml} /> : null}
                reference={<PackageVersionOverview categories={categories} reexports={active?.reexports ?? []} />}
            />
        </>
    );
}

export default PackageOverviewPage;
