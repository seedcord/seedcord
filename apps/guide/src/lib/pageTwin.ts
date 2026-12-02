import { twinDocument } from '@seedcord/ui/twin';

import type { source } from '#lib/source';
import type { InferPageType } from 'fumadocs-core/source';

type GuidePage = InferPageType<typeof source>;

export async function pageTwin(page: GuidePage): Promise<string> {
    const body = await page.data.getText('processed');
    return twinDocument({ title: page.data.title, description: page.data.description, body });
}
