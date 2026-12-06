import { dirname, join } from 'node:path';

import { paint } from '@seedcord/errors';

import { cliLogger } from '#core/cliLogger';
import { PackageManifest } from '#core/modules/PackageManifest';

const CORE = '@seedcord/core';

const logger = cliLogger('Project');

// a plugin built on one copy of core fails to attach to a bot built on another
export function warnOnCoreCopies(projectDir: string): void {
    const project = PackageManifest.read(join(projectDir, 'package.json'));
    const needsCore = project
        .installedDependencies(['dependencies', 'devDependencies'])
        .entries()
        .flatMap(([name, dependency]) => {
            if (!dependency.dependencyNames(['dependencies', 'peerDependencies']).includes(CORE)) return [];
            const core = PackageManifest.findInstalled(CORE, dirname(dependency.path));
            return core === undefined ? [] : [{ name, core }];
        });
    const neededBy = Map.groupBy(needsCore, ({ core }) => core);
    if (neededBy.size < 2) return;

    const copies = neededBy
        .entries()
        .map(
            ([core, needing]) =>
                `${paint.path(dirname(core))}, needed by ${needing.map(({ name }) => paint.bold(name)).join(', ')}`
        );
    logger.utils.block(
        `Found ${String(neededBy.size)} copies of ${CORE}. A plugin fails to attach if it needs a different copy than your bot.`,
        [...copies, `Update these packages to versions that need the same ${paint.bold(CORE)}.`],
        'warn'
    );
}
