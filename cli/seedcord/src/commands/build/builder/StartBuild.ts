import { BotLayout } from '@seedcord/utils/internal';

import { assertConfigFileExists } from '#core/config/assertConfigFileExists';

import { ServerBuild } from './ServerBuild';
import { serverCommands } from './serverCommands';
import { awaitImports } from './serverEntry';

import type { ResolvedServerTarget } from '#core/config/schema';
import type { BundleStats } from './output';
import type { NextCommand } from './TargetBuild';
import type { SetNonNullable } from 'type-fest';

type StartTarget = SetNonNullable<ResolvedServerTarget, 'start'>;

export function startsItself(target: ResolvedServerTarget): target is StartTarget {
    return target.start !== undefined;
}

export class StartBuild extends ServerBuild<StartTarget> {
    public static override check(target: StartTarget): void {
        assertConfigFileExists(target.start, 'build.start');
        super.check(target);
    }

    public nextCommands(bundle: BundleStats): NextCommand[] {
        return serverCommands(this.project.config.configFile, bundle.entry);
    }

    public bundle(): Promise<BundleStats> {
        return this.bundleJs(awaitImports([BotLayout.keyUnder(this.project.configDir, this.target.start)]));
    }
}
