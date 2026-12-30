import path from 'node:path';

import { fileAtRef } from '#src/lib/fileAtRef';
import { posixRelative } from '#src/lib/paths';
import { ChangelogFile } from '#src/release/ChangelogFile';

import type { PublishedPackage } from '#src/lib/published-packages';
import type { Workspace } from '#src/lib/Workspace';

export interface ReleasePackage extends PublishedPackage {
    // the package as the last GitHub release left it. a new package doesn't have one
    previous?: { version: string; changelog: string };
    // a package that only ships a bin, like create-seedcord, runs without being installed
    commandOnly?: true;
    directory: string;
    changelog: string;
}

async function previousRelease(rootDir: string, tag: string, file: string): Promise<ReleasePackage['previous']> {
    const changelog = await fileAtRef(rootDir, tag, file);
    if (changelog === undefined) return undefined;

    const version = new ChangelogFile(changelog).latestVersion;
    return version === undefined ? undefined : { version, changelog };
}

export async function resolvePackages(
    workspace: Workspace,
    entries: readonly PublishedPackage[],
    previousTag: string | undefined
): Promise<ReleasePackage[]> {
    const resolved: ReleasePackage[] = [];

    for (const entry of entries) {
        const pkg = workspace.packageOf(entry.name);
        if (pkg === undefined) throw new Error(`${entry.name} is not a package in this workspace`);

        const changelog = await ChangelogFile.read(path.join(pkg.dir, 'CHANGELOG.md'));
        const directory = posixRelative(workspace.rootDir, pkg.dir);
        const previous =
            previousTag === undefined
                ? undefined
                : await previousRelease(workspace.rootDir, previousTag, `${directory}/CHANGELOG.md`);
        const commandOnly = 'bin' in pkg.packageJson && !('exports' in pkg.packageJson);
        resolved.push({
            name: entry.name,
            version: entry.version,
            ...(previous && { previous }),
            ...(commandOnly && { commandOnly }),
            directory,
            changelog: changelog.contents
        });
    }

    return resolved;
}
