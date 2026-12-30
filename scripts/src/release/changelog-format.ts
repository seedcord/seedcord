import { isStable as isStableVersion, parse } from 'verkit';

export const ORDER = ['stable', 'breaking', 'minor', 'patch'] as const;
export type Bucket = (typeof ORDER)[number];

const VERSION_HEADING = /^## (\S+)/;

export const VERSION_START = /(?=^## )/m;
export const SECTION_START = /(?=^### )/m;
export const NESTED_START = /(?=^#### )/m;

export const HEADING: Record<Bucket, string> = {
    breaking: '### 💥 Breaking',
    stable: '### 🎉 Stable',
    minor: '### ✨ Minor',
    patch: '### 🩹 Patch'
};
const MAJOR_HEADING = '### 💥 Major (breaking)';

export function headingFor(bucket: Bucket, version: string): string {
    const { major, minor, patch } = parse(version);
    // only a 1.0.0 or later major gets the major heading because a 0.x minor can also break things
    const majorRelease = major > 0 && minor === 0 && patch === 0;
    return bucket === 'breaking' && majorRelease ? MAJOR_HEADING : HEADING[bucket];
}

export const DEPENDENCIES = '#### 📦 Seedcord packages';

// changesets writes the plain names. a marked major entry moves to breaking in ChangelogSections
const BUCKET: Record<string, Bucket> = {
    'Major Changes': 'stable',
    'Minor Changes': 'minor',
    'Patch Changes': 'patch',
    '💥 Breaking': 'breaking',
    '💥 Major (breaking)': 'breaking',
    '🎉 Stable': 'stable',
    '✨ Minor': 'minor',
    '🩹 Patch': 'patch'
};

const ENTRY_START = /(?=^- )/m;

export const MARKER = '**BREAKING:**';

// changesets must open a fix with "Fixed". the other forms predate that rule
export const FIX_OPENER = /^(Fixed|Fix|Fixes|Fixing|fix|fixes|fixing|fixed)\b/;
export const REQUIRED_FIX_OPENER = 'Fixed';

export function isStable(version: string): boolean {
    return isStableVersion(version) === true;
}

export function versionOf(section: string): string | undefined {
    return VERSION_HEADING.exec(section)?.[1];
}

export function textBeforeFirstEntry(body: string): string {
    return (body.split(ENTRY_START)[0] ?? '').trim();
}

export function headingOf(section: string): string {
    return section.slice(0, section.indexOf('\n')).replace('### ', '').trim();
}

export function bucketOf(heading: string): Bucket | undefined {
    return BUCKET[heading];
}

export function splitEntries(body: string): string[] {
    return body
        .split(ENTRY_START)
        .map((entry) => entry.replace(/\s+$/, ''))
        .filter((entry) => entry.startsWith('- '));
}

function bodyWithoutNested(section: string): string {
    return (section.split(NESTED_START)[0] ?? '').slice(section.indexOf('\n') + 1);
}

export function entriesOf(versionSection: string): { bucket: Bucket | undefined; text: string }[] {
    return versionSection
        .split(SECTION_START)
        .slice(1)
        .flatMap((part) => {
            const bucket = bucketOf(headingOf(part));
            return splitEntries(bodyWithoutNested(part)).map((text) => ({ bucket, text }));
        });
}
