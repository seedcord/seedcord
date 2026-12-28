import { describeValue, joinList } from './checks';
import { ComponentEmbedError } from './ComponentEmbedError';

import type { Path } from './tree';

// discord silently ignores most unknown keys
export function checkKeys(
    node: Readonly<Record<string, unknown>>,
    what: string,
    allowed: readonly string[],
    path: Path
): void {
    const known = new Set(allowed);
    const unknown = Object.keys(node).find((key) => !known.has(key));
    if (unknown === undefined) return;
    const match = closestKey(unknown, allowed);
    const guess = match === undefined ? '' : ` Did you mean ${describeValue(match)}?`;
    throw new ComponentEmbedError(
        'InvalidProp',
        `${what} doesn't take ${describeValue(unknown)}.${guess} It takes ${joinList(allowed, 'and')}.`,
        { path }
    );
}

// one edit per 3 letters suggests a fix for "descripton" (1 edit) and "spolier" (2 edits). with one per 4, "spolier" doesn't get one because 7 letters allow only 1 edit
const LETTERS_PER_EDIT = 3;

function closestKey(key: string, allowed: readonly string[]): string | undefined {
    const limit = Math.max(1, Math.floor(key.length / LETTERS_PER_EDIT));
    const [best] = allowed
        .map((candidate) => ({ candidate, edits: levenshtein(key, candidate) }))
        .filter(({ edits }) => edits <= limit)
        .toSorted((a, b) => a.edits - b.edits);
    return best?.candidate;
}

function levenshtein(from: string, to: string): number {
    let previous = Array.from({ length: to.length + 1 }, (_, index) => index);
    for (const [row, fromLetter] of [...from].entries()) {
        const current = [row + 1];
        for (const [column, toLetter] of [...to].entries()) {
            const replace = (previous[column] ?? 0) + (fromLetter === toLetter ? 0 : 1);
            const insert = (current[column] ?? 0) + 1;
            const remove = (previous[column + 1] ?? 0) + 1;
            current.push(Math.min(replace, insert, remove));
        }
        previous = current;
    }
    return previous.at(-1) ?? 0;
}
