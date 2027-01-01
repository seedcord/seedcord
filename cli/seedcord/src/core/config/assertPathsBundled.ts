import { SeedcordErrorCode } from '@seedcord/errors';
import { SeedcordError, throwSingleOrAggregate } from '@seedcord/errors/internal';
import { isInside } from '@seedcord/utils/internal';
import { compact } from 'es-toolkit/array/compact';

import { preloadFiles } from '#core/modules/Preload';

import type { Project } from '#core/project/Project';
import type { ResolvedTarget } from './schema';
import type { BotLayout } from '@seedcord/utils/internal';

function listedFolderProblem(layout: BotLayout, folder: string): SeedcordError | undefined {
    if (!layout.inProject(folder)) {
        return new SeedcordError(SeedcordErrorCode.CliListedFolderUnusable, [folder, 'outsideProject']);
    }
    return layout.listedReadProblem(folder);
}

function bundledFiles(target: ResolvedTarget): string[] {
    if (target.kind === 'edge') return [];
    return compact([target.start, ...preloadFiles(target.preload)]);
}

export function assertPathsBundled({ config, files }: Project): void {
    const { target, root } = config;
    if (target.kind === 'server' && isInside(target.outDir, root)) {
        throw new SeedcordError(SeedcordErrorCode.CliConfigOutDirDeletesRoot, [target.outDir, root]);
    }
    const problems = [
        ...config.files.flatMap((folder) => listedFolderProblem(files.layout, folder) ?? []),
        ...bundledFiles(target).flatMap((path) => files.layout.bundleProblem(path) ?? [])
    ];
    throwSingleOrAggregate(problems, SeedcordErrorCode.CliProblems);
}
