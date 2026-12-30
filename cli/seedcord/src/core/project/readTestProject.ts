import { BotLayout } from '@seedcord/utils/internal';

import { pathInBot } from '#core/config/detectTarget';
import { ProjectLoader } from '#core/config/ProjectLoader';
import { openModuleLoader } from '#core/modules/openModuleLoader';
import { packagesUsingSeedcord } from '#core/modules/seedcordDependents';
import { startupShell } from '#core/ShellMode';
import { builtFilesSource, loadListedFiles } from '#src/commands/build/builder/builtFiles';

import type { BuildTarget } from '#core/config/detectTarget';
import type { Plugin } from 'vite';

export interface TestProject {
    readonly instance: string;
    readonly target: BuildTarget;
    readonly vitePlugins: Plugin[];
    // folders of the packages that vite has to transform. node would give them a second copy of @seedcord/core
    readonly inline: string[];
    // the module that tells the bot where its files are
    filesSource(viteRoot: string): string;
}

export async function readTestProject(projectDir: string): Promise<TestProject> {
    const loader = new ProjectLoader(openModuleLoader, startupShell, 'test');
    await using loaded = await loader.readConfig(projectDir);
    const { config, files } = loaded;
    const [lists, vitePlugins] = await Promise.all([files.builtLists(), config.vitePlugins.create()]);

    return {
        instance: config.instance,
        target: config.target,
        vitePlugins: [loadListedFiles(), ...vitePlugins],
        inline: [...new Set(packagesUsingSeedcord(projectDir).map(({ folder }) => folder))],
        filesSource: (viteRoot) =>
            builtFilesSource({
                layout: files.layout,
                lists,
                rootExpression: JSON.stringify(pathInBot(config.target, config.root)),
                rootKey: BotLayout.keyUnder(viteRoot, config.root),
                sourcePaths: true
            })
    };
}
