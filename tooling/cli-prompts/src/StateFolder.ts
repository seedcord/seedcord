import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

import { paint } from '@seedcord/errors';
import { Envapter } from 'envapt';

import type { ILogger } from '@seedcord/types';

export const STATE_FOLDER = '.seedcord';

const JSON_INDENT = 4;

function readJson(path: string): unknown {
    try {
        return JSON.parse(readFileSync(path, 'utf8'));
    } catch {
        return undefined;
    }
}

// the XDG spec treats an empty XDG_CONFIG_HOME as unset. Envapter.get() does the same
function userConfigDir(): string {
    return join(Envapter.get('XDG_CONFIG_HOME', join(homedir(), '.config')), 'seedcord');
}

export interface StateFile<ValueT> {
    readonly name: string;
    readonly defaults: ValueT;
    parse(raw: unknown): ValueT | undefined;
    serialize(value: ValueT): unknown;
}

export class StateFolder {
    private constructor(
        private readonly dir: string,
        private readonly logger: Pick<ILogger, 'warn'>
    ) {}

    public static inProject(projectDir: string, logger: Pick<ILogger, 'warn'>): StateFolder {
        return new StateFolder(join(projectDir, STATE_FOLDER), logger);
    }

    public static forUser(logger: Pick<ILogger, 'warn'>): StateFolder {
        return new StateFolder(userConfigDir(), logger);
    }

    public read<ValueT>(file: StateFile<ValueT>): ValueT {
        return file.parse(readJson(this.pathOf(file.name))) ?? file.defaults;
    }

    public write<ValueT>(file: StateFile<ValueT>, value: ValueT): boolean {
        const path = this.pathOf(file.name);
        try {
            mkdirSync(this.dir, { recursive: true });
            writeFileSync(path, `${JSON.stringify(file.serialize(value), null, JSON_INDENT)}\n`);
            return true;
        } catch (error: unknown) {
            this.logger.warn(`Could not save ${paint.path(path)}`, error);
            return false;
        }
    }

    public remove<ValueT>(file: StateFile<ValueT>): void {
        const path = this.pathOf(file.name);
        try {
            rmSync(path, { force: true });
        } catch (error: unknown) {
            this.logger.warn(`Could not delete ${paint.path(path)}`, error);
        }
    }

    private pathOf(name: string): string {
        return join(this.dir, name);
    }
}
