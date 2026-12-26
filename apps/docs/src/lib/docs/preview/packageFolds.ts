import { codeBlock, PREVIEW_EMOJI } from '@seedcord/ui/cards/LinkPreview';

import { canonicalUrl } from '#lib/site';

import { foldSets, nameTexts } from './foldSets';
import { readmeSamples } from './readmeSamples';

import type { NavigationCategory } from '#lib/docs/types';
import type { PreviewFold } from '@seedcord/ui/cards/LinkPreview';
import type { SizedFold } from './foldSets';

function kindFold({ title, tone, items }: NavigationCategory): SizedFold {
    const links = items.map(({ label, href }) => `[${label}](${canonicalUrl(href)})`).join(', ');
    const names = nameTexts(items.map(({ label }) => label));
    return {
        label: `${title} (${items.length})`,
        texts: [links, ...names].map((text) => `${PREVIEW_EMOJI[tone]} ${text}`)
    };
}

function startTexts(readme: string): string[] {
    const { install, usage } = readmeSamples(readme);
    if (!install) return [];

    const command = codeBlock(install.code, install.lang);
    return usage ? [`${command}\n${codeBlock(usage.code, usage.lang)}`, command] : [command];
}

/** Fold sets for a package's card, biggest first. They shorten the names before they remove the README's sample. */
export function packageFolds(readme: string, categories: readonly NavigationCategory[]): PreviewFold[][] {
    const kinds = categories.map(kindFold);
    const starts = startTexts(readme);
    if (starts.length === 0) return foldSets(kinds);
    return starts.flatMap((text) => foldSets([{ label: 'Get started', texts: [text] }, ...kinds]));
}
