import { BotLayout } from '@seedcord/utils/internal';

import { assertConfigFileExists } from '#core/config/assertConfigFileExists';

import { hostPath } from './hostPath';

import type { PreloadEntry } from '#core/config/schema';
import type { ModuleLoader } from './ModuleLoader';

// seedcord dev restarts the bot in this process. a second import would patch the library again
const ranInThisProcess = new Set<string>();
// the runner after a restart skips the preload and never loads these files again. only a new process runs their new code
const loadedInThisProcess = new Set<string>();

export function preloadFiles(entries: readonly PreloadEntry[]): string[] {
    return entries.flatMap((entry) => (entry.kind === 'file' ? [entry.specifier] : []));
}

function evaluatedFiles(modules: ModuleLoader): Set<string> {
    return new Set(modules.evaluated().map((module) => hostPath(module.file)));
}

async function importEntry(modules: ModuleLoader, entry: PreloadEntry): Promise<void> {
    if (entry.kind === 'package') {
        await modules.importPackage(entry.specifier);
        return;
    }
    assertConfigFileExists(entry.specifier, 'preload');
    await modules.importModule(entry.specifier);
}

export class Preload {
    private readonly files: ReadonlySet<string>;

    constructor(private readonly entries: readonly PreloadEntry[]) {
        this.files = new Set(preloadFiles(entries));
    }

    public static loaded(file: string): boolean {
        return loadedInThisProcess.has(file);
    }

    public assertFilesExist(): void {
        for (const file of this.files) assertConfigFileExists(file, 'preload');
    }

    public builtSpecifiers(configDir: string): string[] {
        return this.entries.map((entry) =>
            entry.kind === 'file' ? BotLayout.keyUnder(configDir, entry.specifier) : entry.specifier
        );
    }

    public async importWith(modules: ModuleLoader): Promise<void> {
        for (const entry of this.entries) {
            if (ranInThisProcess.has(entry.specifier)) continue;
            const before = evaluatedFiles(modules);
            try {
                await importEntry(modules, entry);
                ranInThisProcess.add(entry.specifier);
            } finally {
                for (const file of evaluatedFiles(modules).difference(before)) loadedInThisProcess.add(file);
            }
        }
    }
}
