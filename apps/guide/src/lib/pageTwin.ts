import { twinDocument } from '@seedcord/ui/markdown/twin';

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
    return { title, description, body: await page.data.getText('processed') };
}

export async function pageTwin(page: GuidePage): Promise<string> {
    return twinDocument(await pageText(page));
}
