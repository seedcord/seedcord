import { PAGE_SECTIONS } from '#lib/pageSections';
import { source } from '#lib/source';
import { TwinSections } from '#lib/TwinSections';

export const dynamic = 'force-static';

// 4 of the guide's 730 sections ran past this when it was set, the longest at about 11,000
const SECTION_MAX_CHARS = 6000;
const NOT_FOUND = 404;

export function generateStaticParams(): { slug: string[] }[] {
    return source.getPages().map((page) => ({ slug: PAGE_SECTIONS.fileSegments(page.slugs) }));
}

export async function GET(_req: Request, { params }: { params: Promise<{ slug: string[] }> }): Promise<Response> {
    const { slug } = await params;
    const slugs = PAGE_SECTIONS.pageSegments(slug);
    const page = slugs === undefined ? undefined : source.getPage(slugs);

    if (!page) return Response.json({ error: 'Not found' }, { status: NOT_FOUND });
    const text = { description: page.data.description, body: await page.data.getText('processed') };
    return Response.json(new TwinSections(text, SECTION_MAX_CHARS).cut());
}
