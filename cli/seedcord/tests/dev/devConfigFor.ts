import { dirname, join } from 'node:path';

import { ProjectFiles } from '#core/project/ProjectFiles';
import { realPath } from '#core/project/realPath';
import { StateFolder } from '#core/state/StateFolder';
import { resolvedConfigOf } from '#tests/resolvedConfigOf';
import { silentLogger } from '#tests/silentLogger';

import type { DevRuntimeConfig, DevRuntimeContext } from '#commands/dev/runtime/DevRuntime';
import type { ResolvedSeedcordConfig, ResolvedServerTarget } from '#core/config/schema';
import type { Except } from 'type-fest';

type DevConfigFields = Partial<Except<ResolvedSeedcordConfig, 'target'> & Pick<ResolvedServerTarget, 'preload'>>;

export function devConfigFor(
    root: string,
    instance: string,
    { preload = [], ...fields }: DevConfigFields = {}
): DevRuntimeConfig<ResolvedServerTarget> {
    const entry = realPath(join(root, 'src', instance));
    return {
        ...resolvedConfigOf(root, { instance: entry, ...fields }),
        target: { kind: 'server', start: entry, outDir: realPath(join(root, 'dist')), preload }
    };
}

export function devContextFor(config: ResolvedSeedcordConfig): DevRuntimeContext {
    return {
        files: new ProjectFiles(config),
        state: new StateFolder(dirname(config.configFile), silentLogger),
        watchedSince: Date.now()
    };
}
