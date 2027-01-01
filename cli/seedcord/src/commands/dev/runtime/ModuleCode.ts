import { filterAsync } from 'es-toolkit/array/filterAsync';

import type { DevEnvironment, EnvironmentModuleNode, Plugin } from 'vite';

// vite also lists the file behind a ?url import as a node that only the ?url node imports
function onlyItsOwnFileImports(mod: EnvironmentModuleNode): boolean {
    return mod.importers.size > 0 && mod.importers.values().every((importer) => importer.file === mod.file);
}

export class ModuleCode {
    // vite empties transformResult before hotUpdate. the mappings are kept
    // because a blank line shifts the lines in a stack trace
    private readonly lastBuilt = new Map<string, { code: string; mappings: string }>();

    public get transform(): NonNullable<Plugin['transform']> {
        const { lastBuilt } = this;
        return {
            order: 'post',
            handler(code, id) {
                lastBuilt.set(id, { code, mappings: this.getCombinedSourcemap().mappings });
            }
        };
    }

    // clears the cached code so the bot gets the file again even if you write it back unchanged. the bot unregistered its handlers on the delete
    public forget(modules: EnvironmentModuleNode[]): EnvironmentModuleNode[] {
        for (const { id } of modules) if (id !== null) this.lastBuilt.delete(id);
        return modules;
    }

    // a ?url import is just the file's path. editing the file doesn't change it
    public changed(environment: DevEnvironment, modules: EnvironmentModuleNode[]): Promise<EnvironmentModuleNode[]> {
        // comparing its siblings' rebuilt code is enough because the bot loads the file only through them
        const loaded = modules.filter((mod) => !onlyItsOwnFileImports(mod));
        return filterAsync(loaded, async ({ id, url }) => {
            if (id === null) return true;
            const before = this.lastBuilt.get(id);
            if (!before) return true;
            const transformed = await environment.transformRequest(url).then(
                () => true,
                () => false
            );
            // the bot unregisters a file that fails to transform
            // forgetting its code also makes a revert reach the bot
            if (!transformed) {
                this.lastBuilt.delete(id);
                return true;
            }
            const after = this.lastBuilt.get(id);
            return after?.code !== before.code || after.mappings !== before.mappings;
        });
    }
}
