import path from 'node:path';

import { isPlainObject } from 'es-toolkit/predicate/isPlainObject';

import { fileAtRef } from '#src/lib/fileAtRef';
import { posixRelative } from '#src/lib/paths';
import { ReleaseName } from '#src/release/ReleaseName';
import { releaseTags } from '#src/release/releaseTags';

import type { PublishedPackage } from '#src/lib/published-packages';
import type { Workspace } from '#src/lib/Workspace';
import type { Package } from '@manypkg/get-packages';

function parseManifest(source: string, text: string): Pick<Package['packageJson'], 'name' | 'version' | 'private'> {
    const manifest: unknown = JSON.parse(text);

    if (!isPlainObject(manifest) || typeof manifest.name !== 'string' || typeof manifest.version !== 'string') {
        throw new TypeError(`${source} must contain a string name and version`);
    }

    return { name: manifest.name, version: manifest.version, private: manifest.private === true };
}

export async function readReleasePackages(workspace: Workspace, since?: string): Promise<PublishedPackage[]> {
    const tags = await releaseTags(workspace.rootDir, '--merged', 'HEAD', '--no-contains', 'HEAD');
    const base = since ?? ReleaseName.latestIn(tags);
    const entries: PublishedPackage[] = [];

    for (const pkg of workspace.published()) {
        const { name, version } = pkg.packageJson;
        const file = posixRelative(workspace.rootDir, path.join(pkg.dir, 'package.json'));
        const manifest = base === undefined ? undefined : await fileAtRef(workspace.rootDir, base, file);

        if (manifest !== undefined) {
            const previous = parseManifest(`${base}:${file}`, manifest);
            const unchanged = previous.private !== true && previous.name === name && previous.version === version;

            if (unchanged) continue;
        }

        entries.push({ name, version });
    }

    return entries.toSorted((left, right) => left.name.localeCompare(right.name));
}
