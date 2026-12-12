import { parseChangesetFile } from '@changesets/parse';
import { isPrerelease, parse } from 'verkit';

import { FIX_OPENER, MARKER, REQUIRED_FIX_OPENER } from '#src/release/changelog-format';

export interface Violation {
    file: string;
    reason:
        | 'unknown-package'
        | 'pre-1.0-major'
        | 'unmarked-major'
        | 'empty-summary'
        | 'multi-line'
        | 'block-start'
        | 'breaking-marker'
        | 'breaking-patch'
        | 'breaking-minor'
        | 'too-long'
        | 'semicolon'
        | 'fix-opener';
    detail: string;
}

// an identifier like NON_BREAKING or BREAKING-CHANGE is prose, and _BREAKING:_ is a misspelled marker
const MENTION =
    /\S*(?<![A-Za-z0-9])(?<![A-Za-z0-9][_-])BREAKING(?![A-Za-z0-9])(?![_-][A-Za-z0-9])\S*|\*\*(?!BREAKING)[Bb]reaking\S*/g;
const LEADING_MARKER = `${MARKER} `;
const STABLE_RELEASE = /\b1\.0\.0\b/;
const BLOCK_START = /^(-|\*|\+|\d+\.|#+|>)(?=\s)/;
const CODE_SPAN = /`[^`]*`/g;
const LINK_TARGET = /\]\([^)]*\)/g;
const SENTENCE_END = /[.!?](?=\s|$)/g;
const NOT_A_SENTENCE_END = /\b(?:e\.g|i\.e)\.|\bvs\.|\betc\.(?=\s+[a-z])/g;
const PATCH_SENTENCES = 2;
const SENTENCES = 3;

export class ChangesetRule {
    // package name to its current version
    constructor(private readonly packages: ReadonlyMap<string, string>) {}

    violations(file: string, text: string): Violation[] {
        const { releases, summary } = parseChangesetFile(text);
        const patches = releases.filter((release) => release.type === 'patch');

        return [
            ...this.packageViolations(file, releases, summary),
            ...(summary.trim() === '' ? [{ file, reason: 'empty-summary' as const, detail: 'no summary' }] : []),
            ...lineViolations(file, summary),
            ...markerViolations(file, summary),
            ...lengthViolations(file, summary, patches.length === releases.length),
            ...(prose(summary).includes(';') ? [{ file, reason: 'semicolon' as const, detail: ';' }] : []),
            ...openerViolations(file, summary)
        ];
    }

    private packageViolations(
        file: string,
        releases: readonly { name: string; type: string }[],
        summary: string
    ): Violation[] {
        return releases.flatMap(({ name, type }) => {
            const reason = this.bumpProblem(name, type, summary);
            return reason === undefined ? [] : [{ file, reason, detail: name }];
        });
    }

    private bumpProblem(name: string, type: string, summary: string): Violation['reason'] | undefined {
        const version = this.packages.get(name);
        if (version === undefined) return 'unknown-package';

        const { major, minor, patch } = parse(version);
        const breaking = summary.startsWith(LEADING_MARKER);
        if (type === 'major' && major === 0) return STABLE_RELEASE.test(summary) ? undefined : 'pre-1.0-major';
        if (type === 'major') return breaking ? undefined : 'unmarked-major';
        if (type === 'patch') return breaking ? 'breaking-patch' : undefined;

        // a release candidate for a new major can still break in a minor
        const candidate = minor === 0 && patch === 0 && isPrerelease(version) === true;
        return type === 'minor' && breaking && major > 0 && !candidate ? 'breaking-minor' : undefined;
    }
}

function lineViolations(file: string, summary: string): Violation[] {
    const lines = summary.split('\n').filter((line) => line.trim() !== '').length;

    if (lines > 1) return [{ file, reason: 'multi-line', detail: `${String(lines)} lines` }];

    const start = BLOCK_START.exec(summary.trim())?.[1];
    return start === undefined ? [] : [{ file, reason: 'block-start', detail: start }];
}

function markerViolations(file: string, summary: string): Violation[] {
    const spoken = summary.replaceAll(CODE_SPAN, 'code').replaceAll(LINK_TARGET, '](link)');
    const rest = spoken.startsWith(LEADING_MARKER) ? spoken.slice(LEADING_MARKER.length) : spoken;

    return rest
        .matchAll(MENTION)
        .map((match) => ({ file, reason: 'breaking-marker' as const, detail: match[0] }))
        .toArray();
}

function lengthViolations(file: string, summary: string, patchOnly: boolean): Violation[] {
    const cap = patchOnly ? PATCH_SENTENCES : SENTENCES;
    const counted = [...prose(summary).replaceAll(NOT_A_SENTENCE_END, '').matchAll(SENTENCE_END)].length;

    if (counted <= cap) return [];

    return [{ file, reason: 'too-long', detail: `${String(counted)} sentences` }];
}

function openerViolations(file: string, summary: string): Violation[] {
    const opener = FIX_OPENER.exec(summary.replace(MARKER, '').trim())?.[1];

    return opener === undefined || opener === REQUIRED_FIX_OPENER
        ? []
        : [{ file, reason: 'fix-opener', detail: opener }];
}

function prose(summary: string): string {
    return summary.replaceAll(CODE_SPAN, 'code').replace(MARKER, '');
}
