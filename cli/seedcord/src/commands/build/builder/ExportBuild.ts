import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { BotLayout } from '@seedcord/utils/internal';

import { ENTRY_FILE_NAME } from './output';
import { ServerBuild } from './ServerBuild';
import { exportInstance } from './serverEntry';

import type { BundleStats } from './output';
import type { NextCommand } from './TargetBuild';
import type { PluginOption } from 'vite';

const DECLARATIONS_NAME = 'types';
const ENTRY_DECLARATIONS_NAME = ENTRY_FILE_NAME.replace(/\.mjs$/, '.d.mts');

export class ExportBuild extends ServerBuild {
    public nextCommands(): NextCommand[] {
        return [['start', 'this build only exports your bot. set build.start to run it with node']];
    }

    public bundle(): Promise<BundleStats> {
        const { config, configDir } = this.project;
        return this.bundleJs(exportInstance(BotLayout.keyUnder(configDir, config.instance)));
    }

    public override async writeTypes(): Promise<void> {
        const { config } = this.project;
        const { outDir } = this.target;
        const tsconfig = this.project.tsconfig();
        // loaded here so a start build never loads rolldown-plugin-dts or its native parser
        const { dts } = await import('rolldown-plugin-dts');
        // justified: the plugin is typed against npm rolldown and vite against its bundled copy. tsgo 7.0 runs out of stack comparing the two.
        // remove the cast once tc runs on typescript 7.1. it has the fix from microsoft/typescript-go#4913
        const declarations = dts({ dtsOnly: true, ...(tsconfig !== undefined && { tsconfig }) }) as PluginOption;
        await this.buildBot([declarations], {
            outDir,
            emptyOutDir: false,
            rolldownOptions: {
                input: { [DECLARATIONS_NAME]: config.instance },
                output: { format: 'esm', entryFileNames: '[name].mjs' }
            }
        });
        // index.mjs exports only the default
        await writeFile(
            join(outDir, ENTRY_DECLARATIONS_NAME),
            `export { default } from './${DECLARATIONS_NAME}.mjs';\n`
        );
    }
}
