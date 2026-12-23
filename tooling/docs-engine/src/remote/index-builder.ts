import { compareReversed, getMajor, getMinor, isPrerelease, isValid } from 'verkit';

import type { IndexJson, PackageIndexEntry, StableChannel } from '#remote/index-json';
import type { EntityTone } from '#src/tones';

export interface PackageVersionsInput {
    folder: string;
    fullName: string;
    versions: readonly string[];
    npmLatest?: string;
    entities?: Record<string, EntityTone>;
    description?: string;
    workspace?: string;
}

export interface BuildIndexOptions {
    updatedAt: string;
    pathTemplates?: { stable: string; prerelease: string };
}

const DEFAULT_PATH_TEMPLATES = {
    stable: 'packages/{name}/releases/{version}/project.json',
    prerelease: 'packages/{name}/prerelease/{version}/project.json'
} as const;

/**
 * Assemble an {@link IndexJson} from each package's full version list. {@link latestOf} picks each
 * entry's `latest`. Stable versions set `stable.latest` and the per-minor and per-major line-head maps.
 * The newest prerelease becomes `prerelease.latest`. It skips invalid version strings.
 */
export function buildIndex(packages: readonly PackageVersionsInput[], options: BuildIndexOptions): IndexJson {
    const entries: Record<string, PackageIndexEntry> = {};
    for (const pkg of packages) {
        entries[pkg.folder] = buildEntry(pkg);
    }

    return {
        schemaVersion: 1,
        updatedAt: options.updatedAt,
        pathTemplates: options.pathTemplates ?? { ...DEFAULT_PATH_TEMPLATES },
        packages: entries
    };
}

function buildEntry(pkg: PackageVersionsInput): PackageIndexEntry {
    const valids = pkg.versions.filter((version) => isValid(version));
    const stable = valids.filter((version) => !isPrerelease(version));
    const pre = valids.filter((version) => isPrerelease(version));

    const entry: PackageIndexEntry = {
        fullName: pkg.fullName,
        latest: latestOf(valids, pkg.npmLatest) ?? null,
        stable: buildStable(stable),
        prerelease: buildPrerelease(pre)
    };

    if (pkg.entities && Object.keys(pkg.entities).length > 0) {
        entry.entities = pkg.entities;
    }

    if (pkg.description) {
        entry.description = pkg.description;
    }

    if (pkg.workspace) {
        entry.workspace = pkg.workspace;
    }

    return entry;
}

/**
 * The version `/latest/` serves: npm's latest tag when the docs have that version, otherwise the newest
 * stable version, otherwise the newest prerelease. It ignores anything unparseable.
 */
export function latestOf(versions: readonly string[], npmLatest: string | undefined): string | undefined {
    const valids = versions.filter((version) => isValid(version)).toSorted(compareReversed);
    // the tag only counts once the docs have that version because npm can tag a version before its docs sync
    if (npmLatest !== undefined && valids.includes(npmLatest)) return npmLatest;
    return valids.find((version) => !isPrerelease(version)) ?? valids[0];
}

function buildStable(versions: readonly string[]): StableChannel | null {
    const sorted = versions.toSorted(compareReversed);
    const [latest] = sorted;
    if (!latest) {
        return null;
    }

    return {
        latest,
        latestByMinor: headsBy(sorted, (version) => `${getMajor(version)}.${getMinor(version)}`),
        latestByMajor: headsBy(sorted, (version) => `${getMajor(version)}`)
    };
}

function buildPrerelease(versions: readonly string[]): { latest: string } | null {
    const [latest] = versions.toSorted(compareReversed);
    return latest ? { latest } : null;
}

// the first version seen for a key is its line head because `sorted` is descending.
function headsBy(sorted: readonly string[], keyOf: (version: string) => string): Record<string, string> {
    const heads: Record<string, string> = {};
    for (const version of sorted) {
        const key = keyOf(version);
        heads[key] ??= version;
    }
    return heads;
}
