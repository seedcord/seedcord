import { TWIN } from '@seedcord/ui/site/PageAsset';
import { HttpStatus } from '@seedcord/utils/internal/http';

import { PageAssetRoute } from '#lib/PageAssetRoute';
import { pageTwin } from '#lib/pageTwin';

export const dynamic = 'force-static';

const MARKDOWN = 'text/markdown; charset=utf-8';
const ROUTE = new PageAssetRoute(TWIN);

export function generateStaticParams(): { slug: string[] }[] {
    return ROUTE.staticParams();
}

export async function GET(_req: Request, { params }: { params: Promise<{ slug: string[] }> }): Promise<Response> {
    const page = await ROUTE.pageAt(params);
    if (!page)
        return new Response('Not found\n', { status: HttpStatus.NotFound, headers: { 'content-type': MARKDOWN } });

    return new Response(await pageTwin(page), { headers: { 'content-type': MARKDOWN } });
}
