import { HOME_URL } from '@seedcord/ui/site/sites';

import { FENCED_BLOCK } from '#lib/docs/comments/fence';

const RELATIVE_LINK = /\]\((\/[^)\s]*)\)/g;
// joins the wrapped lines of the TSDoc source because discord turns every newline into a line break
const SOURCE_WRAP = /(?<!\n)\n(?![ \t]*(?:[-*+] |\d+\. |\n))[ \t]*/g;
const GAP_BETWEEN_ITEMS = /^([ \t]*(?:[-*+]|\d+\.) .*)\n{2,}(?=[ \t]*(?:[-*+]|\d+\.) )/gm;
const EXTRA_BLANK_LINES = /\n{3,}/g;

function discordProse(prose: string): string {
    return prose
        .replaceAll(RELATIVE_LINK, (_, path: string) => `](${new URL(path, HOME_URL).href})`)
        .replaceAll(SOURCE_WRAP, ' ')
        .replaceAll(GAP_BETWEEN_ITEMS, '$1\n')
        .replaceAll(EXTRA_BLANK_LINES, '\n\n')
        .trim();
}

export function discordMarkdown(summary: string): string {
    const fences = summary.match(FENCED_BLOCK) ?? [];
    return summary
        .split(FENCED_BLOCK)
        .flatMap((prose, at) => [discordProse(prose), fences[at] ?? ''])
        .filter((block) => block !== '')
        .join('\n');
}

/** `Name` for each name up to `max`, then how many more there are. */
export function codeNames(names: readonly string[], max = names.length): string {
    const shown = names
        .slice(0, max)
        .map((name) => `\`${name}\``)
        .join(' ');
    return names.length > max ? `${shown} and ${names.length - max} more` : shown;
}
