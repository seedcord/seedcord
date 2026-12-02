import { twinDocument } from '@seedcord/ui/twin';

import type { source } from '#lib/source';

type GuidePage = ReturnType<typeof source.getPages>[number];

export async function pageTwin(page: GuidePage): Promise<string> {
    const body = await page.data.getText('processed');
    return twinDocument({ title: page.data.title, description: page.data.description, body });
}
