import { llmsFull } from '#lib/agents';
import { pageTwin } from '#lib/pageTwin';
import { source } from '#lib/source';

export const dynamic = 'force-static';

export async function GET(): Promise<Response> {
    const pages = source.getPages();
    const documents = await Promise.all(pages.map(pageTwin));

    return new Response(llmsFull(documents), { headers: { 'content-type': 'text/plain; charset=utf-8' } });
}
