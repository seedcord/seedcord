import { PageAssetRoute } from '#lib/PageAssetRoute';
import { PAGE_SECTIONS } from '#lib/pageSections';
import { pageText } from '#lib/pageTwin';
import { TwinSections } from '#lib/TwinSections';

export const dynamic = 'force-static';

// 4 of the guide's 730 sections ran past this when it was set, the longest at about 11,000 characters
const SECTION_MAX_CHARS = 6000;
const NOT_FOUND = 404;
const ROUTE = new PageAssetRoute(PAGE_SECTIONS);

export function generateStaticParams(): { slug: string[] }[] {
    return ROUTE.staticParams();
}

export async function GET(_req: Request, { params }: { params: Promise<{ slug: string[] }> }): Promise<Response> {
    const page = await ROUTE.pageAt(params);
    if (!page) return Response.json({ error: 'Not found' }, { status: NOT_FOUND });

    // the build cuts the sections because parsing 8 twins in the worker took about 130ms of cpu, and a free-plan worker gets 10ms per request
    return Response.json(new TwinSections(await pageText(page), SECTION_MAX_CHARS).cut());
}
