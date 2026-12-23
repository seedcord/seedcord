import {
    compareReversed,
    getMajor,
    isGreaterThan,
    isPrerelease as versionIsPrerelease,
    normalize,
    tryParse
} from 'verkit';

import type { Channel, PackageIndexEntry } from '#remote/index-json';

export function isPrerelease(version: string): boolean {
    return versionIsPrerelease(version) === true;
}

// the sync stores a version in this channel's R2 folder, even when the index serves it as latest
export function channelOf(version: string): Channel {
    return isPrerelease(version) ? 'prerelease' : 'stable';
}

function sortVersionsDesc(versions: readonly string[]): string[] {
    return versions.toSorted(compareReversed);
}

/**
 * The distinct stable line heads to surface in the version picker, descending. This is the union of
 * the per-minor and per-major latest maps. `latestByMajor['0']` repeats the newest 0.x minor.
 */
export function stableLineHeads(channel: {
    latestByMinor: Record<string, string>;
    latestByMajor: Record<string, string>;
}): string[] {
    return sortVersionsDesc([
        ...new Set([...Object.values(channel.latestByMinor), ...Object.values(channel.latestByMajor)])
    ]);
}

export function servedStableVersions(channel: Parameters<typeof stableLineHeads>[0]): string[] {
    const majorHeads = Object.values(channel.latestByMajor).filter((version) => getMajor(version) > 0);
    // keep two 0.x minors because they can break like majors. after 1.0 the picker shows only the last one
    const zeroMinorsShown = majorHeads.length === 0 ? 2 : 1;
    const zeroMinors = stableLineHeads(channel)
        .filter((version) => getMajor(version) === 0)
        .slice(0, zeroMinorsShown);
    return sortVersionsDesc([...majorHeads, ...zeroMinors]);
}

export function servedPrerelease({
    stable,
    prerelease
}: Pick<PackageIndexEntry, 'stable' | 'prerelease'>): string | null {
    if (!prerelease) return null;
    return stable && !isGreaterThan(prerelease.latest, stable.latest) ? null : prerelease.latest;
}

/**
 * The version that replaces an old `version`. That's the newest patch of the same minor if the docs still
 * show that minor, then the newest release of the same major, then the newest stable release. An old prerelease
 * maps to the current prerelease of its major when that one is newer. Returns `null` when the docs still show
 * `version`, when `version` isn't a full semver string, or when nothing newer exists.
 */
export function replacementVersion(
    entry: Pick<PackageIndexEntry, 'stable' | 'prerelease'>,
    version: string
): string | null {
    const requested = tryParse(version);
    if (!requested || normalize(requested) !== version) return null;

    const { stable } = entry;
    const next = servedPrerelease(entry);
    const served = stable ? servedStableVersions(stable) : [];
    if (next === version || served.includes(version)) return null;

    const lineHead = [
        stable?.latestByMinor[`${requested.major}.${requested.minor}`],
        stable?.latestByMajor[String(requested.major)],
        stable?.latest
    ].find((candidate) => candidate !== undefined && served.includes(candidate));
    const prereleaseHead =
        versionIsPrerelease(requested) && next !== null && getMajor(next) === requested.major ? next : undefined;
    return (
        [lineHead, prereleaseHead].find(
            (candidate) => candidate !== undefined && isGreaterThan(candidate, requested)
        ) ?? null
    );
}
