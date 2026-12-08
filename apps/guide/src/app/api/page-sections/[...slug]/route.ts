import { HttpStatus } from '@seedcord/utils/internal/http';

import { PageAssetRoute } from '#lib/PageAssetRoute';
import { PAGE_SECTIONS } from '#lib/pageSections';
import { pageText } from '#lib/pageTwin';
import { TwinSections } from '#lib/TwinSections';

export const dynamic = 'force-static';

// 4 of the guide's 730 sections ran past this when it was set, the longest at about 11,000 characters
const SECTION_MAX_CHARS = 6000;
const ROUTE = new PageAssetRoute(PAGE_SECTIONS);

export function generateStaticParams(): { slug: string[] }[] {
    return ROUTE.staticParams();
}

export async function GET(_req: Request, { params }: { params: Promise<{ slug: string[] }> }): Promise<Response> {
    const page = await ROUTE.pageAt(params);
    if (!page) return Response.json({ error: 'Not found' }, { status: HttpStatus.NotFound });

    // cut at build time because parsing the pages for one answer took the worker about 130ms of cpu, and the free plan allows 10ms
    return Response.json(new TwinSections(await pageText(page), SECTION_MAX_CHARS).cut());
}
