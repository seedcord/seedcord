import { ENV_BOOTSTRAP_ID } from '#core/modules/envBootstrap';

import { builtFilesSource, loadListedFiles, PLACEHOLDER_ROOT } from './builtFiles';

import type { EntryPlugins } from './builtFiles';
import type { Except } from 'type-fest';
import type { Plugin } from 'vite';

export const ENTRY_ID = 'seedcord:entry';
const RESOLVED_ENTRY_ID = `\0${ENTRY_ID}`;

// undefined once next.js bundles the entry
const ROOT_EXPRESSION = `import.meta.dirname ?? ${JSON.stringify(PLACEHOLDER_ROOT)}`;

const ONLY_EXPORTS_WARNING =
    "This build only exports your bot, so running it doesn't start your bot. Set build.start in seedcord.config.ts and build again, or import this file from your app.";

type EntryBuiltFiles = Except<Parameters<typeof builtFilesSource>[0], 'rootExpression' | 'sourcePaths'>;

export function isServerEntry(moduleId: string | null | undefined): boolean {
    return moduleId === RESOLVED_ENTRY_ID;
}

// these two use await import because static imports run before the code that registers the built files
export function runStartFile(startKey: string): string[] {
    return [`await import(${JSON.stringify(startKey)});`];
}

export function exportInstance(instanceKey: string): string[] {
    return [
        `const { default: bot } = await import(${JSON.stringify(instanceKey)});`,
        `if (import.meta.main) console.warn(${JSON.stringify(ONLY_EXPORTS_WARNING)});`,
        'export default bot;'
    ];
}

export function serverEntry(builtFiles: EntryBuiltFiles, preload: string[], importBot: string[]): EntryPlugins {
    const registerFiles = builtFilesSource({ ...builtFiles, rootExpression: ROOT_EXPRESSION, sourcePaths: false });
    const importPreload = preload.map((specifier) => `await import(${JSON.stringify(specifier)});`);
    const source = [registerFiles, `await import('${ENV_BOOTSTRAP_ID}');`, ...importPreload, ...importBot, ''].join(
        '\n'
    );
    const entry: Plugin = {
        name: ENTRY_ID,
        resolveId: (id) => (id === ENTRY_ID ? RESOLVED_ENTRY_ID : undefined),
        load: (id) => (id === RESOLVED_ENTRY_ID ? source : undefined)
    };
    return [entry, loadListedFiles()];
}
