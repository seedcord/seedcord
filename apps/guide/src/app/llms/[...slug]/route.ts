import { TWIN } from '@seedcord/ui/PageAsset';

import { pageTwin } from '#lib/pageTwin';
import { source } from '#lib/source';

export const dynamic = 'force-static';

const MARKDOWN = 'text/markdown; charset=utf-8';
const NOT_FOUND = 404;

export function generateStaticParams(): { slug: string[] }[] {
    return source.getPages().map((page) => ({ slug: TWIN.fileSegments(page.slugs) }));
}

export async function GET(_req: Request, { params }: { params: Promise<{ slug: string[] }> }): Promise<Response> {
    const { slug } = await params;
    const slugs = TWIN.pageSegments(slug);
    const page = slugs === undefined ? undefined : source.getPage(slugs);

    if (!page) return new Response('Not found\n', { status: NOT_FOUND, headers: { 'content-type': MARKDOWN } });

    return new Response(await pageTwin(page), { headers: { 'content-type': MARKDOWN } });
}
