import { postFromParams } from '#lib/blog/posts';

import type { PostParams } from '#lib/blog/posts';

export const dynamic = 'force-static';
export const dynamicParams = false;

export async function GET(_request: Request, route: PostParams): Promise<Response> {
    const post = await postFromParams(route);
    const markdown = await post.markdown();
    return new Response(markdown, { headers: { 'content-type': 'text/markdown; charset=utf-8' } });
}

export { postParams as generateStaticParams } from '#lib/blog/posts';
