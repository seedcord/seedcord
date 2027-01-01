import { readFile } from 'node:fs/promises';

import { takeWhile } from 'es-toolkit/array/takeWhile';

import { DEPENDENCIES, entriesOf, HEADING, isStable, VERSION_START, versionOf } from '#src/release/changelog-format';
import { ChangelogSections } from '#src/release/ChangelogSections';

const PRERELEASE = /^(\d+\.\d+\.\d+)-/;
const NOTE = /^---$/m;
const DEPENDENCY_NAME = /^- `([^`]+)` \S+/gm;
const DEPENDENCY_BUMP = /^- `[^`]+` \S+ → \S+$/gm;
const PRERELEASE_TO = /(\d+\.\d+\.\d+)-\S+$/;

export class ChangelogFile {
    static async read(filePath: string): Promise<ChangelogFile> {
        return new ChangelogFile(await readFile(filePath, 'utf8'));
    }

    constructor(private readonly text: string) {}

    get contents(): string {
        return this.text;
    }

    get latestVersion(): string | undefined {
        return this.releases()[0]?.version;
    }

    sectionFor(version: string): string | undefined {
        return this.releases().find((release) => release.version === version)?.section;
    }

    // the next stable section repeats every entry in these
    prereleasesSinceStable(): string[] {
        return takeWhile(this.releases(), ({ version }) => !isStable(version)).map(({ section }) => section);
    }

    withoutSupersededPrereleases(): ChangelogFile {
        let stable: { version: string; section: string } | undefined;
        const kept: string[] = [];

        for (const section of this.sections()) {
            const version = versionOf(section);
            if (version && isStable(version)) stable = { version, section };

            const base = PRERELEASE.exec(version ?? '')?.[1];
            // after a package rename, an older prerelease can carry a higher version than the stable above it
            const superseded =
                base !== undefined &&
                stable !== undefined &&
                (base === stable.version ||
                    (compareCore(base, stable.version) < 0 && carriesEveryEntry(stable.section, section)));

            if (superseded) {
                kept.push(bumpsOf(section));
                // a --- block is a hand written note
                const note = NOTE.exec(section);
                if (note) kept.push(section.slice(note.index));
                continue;
            }
            kept.push(section);
        }

        return new ChangelogFile(kept.join('').replace(/\n*$/, '\n'));
    }

    private releases(): { version: string; section: string }[] {
        return this.sections().flatMap((section) => {
            const version = versionOf(section);
            return version === undefined ? [] : [{ version, section }];
        });
    }

    private sections(): string[] {
        return this.text.split(VERSION_START);
    }
}

// changesets starts a stable entry's bumps at the last prerelease and skips a peer that a prerelease moved into range
function bumpsOf(prerelease: string): string {
    const bumps = prerelease.match(DEPENDENCY_BUMP)?.map((line) => line.replace(PRERELEASE_TO, '$1'));

    return bumps ? `${HEADING.patch}\n\n${DEPENDENCIES}\n\n${bumps.join('\n')}\n\n` : '';
}

// history rewritten by hand left some prerelease entries that the stable sections don't repeat.
// both sides compare in their regrouped form because changesets marks a breaking entry inline
function carriesEveryEntry(rawStable: string, rawPrerelease: string): boolean {
    const stable = new ChangelogSections(rawStable).regrouped().contents;
    const prerelease = new ChangelogSections(rawPrerelease).regrouped().contents;
    const packages = prerelease
        .matchAll(DEPENDENCY_NAME)
        .map((match) => match[1] ?? '')
        .toArray();

    return (
        entriesOf(prerelease).every(({ text }) => stable.includes(text)) &&
        packages.every((name) => stable.includes(`- \`${name}\` `))
    );
}

function compareCore(left: string, right: string): number {
    const theirs = right.split('.').map(Number);

    for (const [index, part] of left.split('.').map(Number).entries()) {
        const diff = part - (theirs[index] ?? 0);
        if (diff !== 0) return diff;
    }

    return 0;
}
