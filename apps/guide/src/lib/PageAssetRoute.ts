import { source } from '#lib/source';

import type { PageAsset } from '@seedcord/ui/site/PageAsset';
import type { InferPageType } from 'fumadocs-core/source';

interface SlugParams {
    slug: string[];
}

export class PageAssetRoute {
    constructor(private readonly asset: PageAsset) {}

    staticParams(): SlugParams[] {
        return source.getPages().map((page) => ({ slug: this.asset.fileSegments(page.slugs) }));
    }

    async pageAt(params: Promise<SlugParams>): Promise<InferPageType<typeof source> | undefined> {
        const { slug } = await params;
        // getPage defaults an undefined slug list to the root page
        const slugs = this.asset.pageSegments(slug);
        return slugs === undefined ? undefined : source.getPage(slugs);
    }
}
