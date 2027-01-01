import { takeWhile } from 'es-toolkit/array/takeWhile';

import { twinBlocks } from '@seedcord/ui/markdown';

import type { TwinBlock } from '@seedcord/ui/markdown';

/** The blocks under a README's `##` heading with this exact text. */
export function readmeSection(readme: string, title: string): TwinBlock[] {
    const blocks = twinBlocks(readme);
    const at = blocks.findIndex(({ heading }) => heading?.depth === 2 && heading.text === title);
    return at === -1
        ? []
        : takeWhile(blocks.slice(at + 1), ({ heading }) => heading === undefined || heading.depth > 2);
}
