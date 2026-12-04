import { FENCED_BLOCK } from '#lib/docs/comments/fence';

// TSDoc summaries carry markdown (links, code spans) that a plain-text sink renders literally.
export function plainSummary(text: string): string {
    return text
        .replace(FENCED_BLOCK, ' ')
        .replaceAll(/\[([^\]]+)\]\((?:\/|#|https?:\/\/)[^)]*\)/g, '$1')
        .replaceAll('`', '')
        .replaceAll(/\s+/g, ' ')
        .trim();
}
