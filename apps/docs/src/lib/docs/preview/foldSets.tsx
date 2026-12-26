import { TextDisplay } from 'discord-component-embed';
import { range } from 'es-toolkit';

import { codeNames } from './discordMarkdown';

import type { PreviewFold } from '@seedcord/ui/cards/LinkPreview';

export interface SizedFold {
    label: string;
    // biggest first because PreviewCard shows the first set that fits
    texts: readonly string[];
}

const MOST_NAMES = 40;
const FEWEST_NAMES = 4;
const STEP = 2;

/** Texts that list the names as inline code. Each text shows two names fewer than the one before it. */
export const nameTexts = (names: readonly string[]): string[] =>
    range(MOST_NAMES, FEWEST_NAMES - 1, -STEP).map((max) => codeNames(names, max));

/** The folds at every size, biggest first. A fold with fewer sizes keeps its smallest one. */
export function foldSets(folds: readonly SizedFold[]): PreviewFold[][] {
    const sizes = Math.max(...folds.map(({ texts }) => texts.length));
    return range(sizes).map((size) =>
        folds.map(({ label, texts }) => ({
            label,
            content: <TextDisplay>{texts[size] ?? texts.at(-1)}</TextDisplay>
        }))
    );
}
