import { latestOf } from '@seedcord/docs-engine';

import type { NpmRegistry } from '#src/docs/NpmRegistry';
import type { IndexJson, PackageIndexEntry, PackageVersionsInput } from '@seedcord/docs-engine';

export interface EmittedEntry {
    folder: string;
    fullName: string;
    version: string;
    entities: PackageVersionsInput['entities'];
    description: string | undefined;
    workspace: string | undefined;
}

interface UnionPackage {
    fullName: string;
    versions: Set<string>;
    remoteEntities: PackageVersionsInput['entities'];
    emittedEntities: Map<string, PackageVersionsInput['entities']>;
    description: string | undefined;
    workspace: string | undefined;
}

function remoteVersions(entry: PackageIndexEntry): Set<string> {
    const versions = new Set<string>();
    if (entry.latest !== null) versions.add(entry.latest);
    if (entry.stable) {
        versions.add(entry.stable.latest);
        for (const v of Object.values(entry.stable.latestByMinor)) versions.add(v);
        for (const v of Object.values(entry.stable.latestByMajor)) versions.add(v);
    }
    if (entry.prerelease) versions.add(entry.prerelease.latest);
    return versions;
}

// The index stores only the newest version of each minor and each major, plus prerelease.latest and latest.
// Before 1.0 the docs keep exactly the newest patch of each minor. Those stored versions plus the emitted ones
// make up every version the docs keep.
export function buildUnionInputs(
    remote: IndexJson | null,
    emitted: readonly EmittedEntry[],
    registry: NpmRegistry
): PackageVersionsInput[] {
    const byFolder = new Map<string, UnionPackage>();

    for (const [folder, entry] of Object.entries(remote?.packages ?? {})) {
        byFolder.set(folder, {
            fullName: entry.fullName,
            versions: remoteVersions(entry),
            remoteEntities: entry.entities,
            emittedEntities: new Map(),
            description: entry.description,
            workspace: entry.workspace
        });
    }

    for (const e of emitted) {
        const current = byFolder.get(e.folder) ?? {
            fullName: e.fullName,
            versions: new Set<string>(),
            remoteEntities: undefined,
            emittedEntities: new Map(),
            description: undefined,
            workspace: undefined
        };
        current.versions.add(e.version);
        current.emittedEntities.set(e.version, e.entities);
        current.description = e.description;
        current.workspace = e.workspace;
        byFolder.set(e.folder, current);
    }

    const inputs: PackageVersionsInput[] = [];
    for (const [folder, value] of byFolder) {
        const versions = registry.withoutDeprecated(value.fullName, value.versions);
        const npmLatest = registry.latestTag(value.fullName);
        const latest = latestOf(versions, npmLatest);
        // only the version on /latest/ replaces the remote map because the site reads it as that page's symbols
        const entities = (latest === undefined ? undefined : value.emittedEntities.get(latest)) ?? value.remoteEntities;
        inputs.push({
            folder,
            fullName: value.fullName,
            versions,
            ...(npmLatest !== undefined && { npmLatest }),
            ...(entities && { entities }),
            ...(value.description && { description: value.description }),
            ...(value.workspace && { workspace: value.workspace })
        });
    }
    return inputs;
}
