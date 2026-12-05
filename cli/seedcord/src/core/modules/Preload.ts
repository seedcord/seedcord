import { existsSync } from 'node:fs';

import { SeedcordErrorCode } from '@seedcord/errors';
import { SeedcordError } from '@seedcord/errors/internal';
import { BotLayout } from '@seedcord/utils/internal';

import type { PreloadEntry } from '#core/config/schema';
import type { ModuleLoader } from './ModuleLoader';

// seedcord dev restarts a node bot inside the CLI's process. a second run would register everything twice
const ranInThisProcess = new Set<string>();

export class Preload {
    private readonly files: ReadonlySet<string>;

    constructor(private readonly entries: readonly PreloadEntry[] = []) {
        this.files = new Set(entries.flatMap((entry) => (entry.kind === 'file' ? [entry.path] : [])));
    }

    public holds(file: string): boolean {
        return this.files.has(file);
    }

    public assertFilesExist(): void {
        for (const file of this.files) {
            if (!existsSync(file)) throw new SeedcordError(SeedcordErrorCode.CliFileNotFound, [file, 'preload']);
        }
    }

    public builtSpecifiers(configDir: string): string[] {
        return this.entries.map((entry) =>
            entry.kind === 'file' ? BotLayout.keyUnder(configDir, entry.path) : entry.specifier
        );
    }

    public async importWith(modules: ModuleLoader): Promise<void> {
        this.assertFilesExist();
        for (const entry of this.entries) {
            const [key, load] =
                entry.kind === 'file'
                    ? [entry.path, () => modules.importModule(entry.path)]
                    : [entry.specifier, () => modules.importPackage(entry.specifier)];
            if (ranInThisProcess.has(key)) continue;
            ranInThisProcess.add(key);
            // a later entry can read what an earlier one registered
            await load();
        }
    }
}
