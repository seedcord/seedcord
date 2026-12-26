import { twinDocument, withPageUrl } from '@seedcord/ui/markdown';

import { canonicalUrl } from '#lib/site';

import type { source } from '#lib/source';
import type { InferPageType } from 'fumadocs-core/source';

type GuidePage = InferPageType<typeof source>;

export interface PageText {
    title: string;
    description: string | undefined;
    body: string;
}

export async function pageText(page: GuidePage): Promise<PageText> {
    const { title, description } = page.data;
    const body = withPageUrl(await page.data.getText('processed'), canonicalUrl(page.url));
    return { title, description, body };
}

export async function pageTwin(page: GuidePage): Promise<string> {
    return twinDocument(await pageText(page));
}
