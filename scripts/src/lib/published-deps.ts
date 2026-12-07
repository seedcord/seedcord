import { isBuiltin } from 'node:module';

import { uniq } from 'es-toolkit';
import { preProcessFile } from 'typescript';

import type { PackageJson, SetRequired } from 'type-fest';

export type PublishedManifest = SetRequired<
    Pick<PackageJson, 'name' | 'files' | 'dependencies' | 'peerDependencies' | 'peerDependenciesMeta'>,
    'name'
>;

interface UnpassedPeer {
    dependent: string;
    dependency: string;
    peer: string;
}

const names = (field: PackageJson['dependencies']): string[] => Object.keys(field ?? {});

const installedWith = (manifest: PublishedManifest): Set<string> =>
    new Set([...names(manifest.dependencies), ...names(manifest.peerDependencies)]);

// yarn takes a package's peers only from the package that depends on it. if that package doesn't list
// them, yarn installs a second copy of the dependency with its own module state
export function unpassedPeers(manifests: readonly PublishedManifest[]): UnpassedPeer[] {
    const byName = new Map(manifests.map((manifest) => [manifest.name, manifest]));
    return manifests.flatMap((dependent) => {
        const provided = installedWith(dependent);
        return names(dependent.dependencies).flatMap((name) => {
            const dependency = byName.get(name);
            if (dependency === undefined) return [];
            return names(dependency.peerDependencies)
                .filter((peer) => dependency.peerDependenciesMeta?.[peer]?.optional !== true && !provided.has(peer))
                .map((peer) => ({ dependent: dependent.name, dependency: name, peer }));
        });
    });
}

// a specifier with a scheme, like cloudflare:workers, isn't an npm package
function isPackage(specifier: string): boolean {
    return !isBuiltin(specifier) && !/^[.#]/.test(specifier) && !specifier.includes(':');
}

function packageOf(specifier: string): string {
    const [scope = '', name = ''] = specifier.split('/');
    return scope.startsWith('@') ? `${scope}/${name}` : scope;
}

export function undeclaredImports(manifest: PublishedManifest, declarations: string): string[] {
    const declared = installedWith(manifest);
    const imported = preProcessFile(declarations).importedFiles.map(({ fileName }) => fileName);
    return uniq(imported.filter(isPackage).map(packageOf)).filter(
        (name) => name !== manifest.name && !declared.has(name)
    );
}
