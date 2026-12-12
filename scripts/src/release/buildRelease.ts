import { isStable } from '#src/release/changelog-format';
import { resolvePackages } from '#src/release/release-packages';
import { ReleaseEntries } from '#src/release/ReleaseEntries';
import { ReleaseName } from '#src/release/ReleaseName';
import { ReleaseNotes } from '#src/release/ReleaseNotes';
import { releaseTags } from '#src/release/releaseTags';

import type { PublishedPackage } from '#src/lib/published-packages';
import type { Workspace } from '#src/lib/Workspace';

export interface BuiltRelease {
    name: ReleaseName;
    body: string;
    prerelease: boolean;
}

export async function buildRelease(
    workspace: Workspace,
    entries: readonly PublishedPackage[],
    repo: string
): Promise<BuiltRelease> {
    const published = await resolvePackages(workspace, entries);

    const tags = await releaseTags(workspace.rootDir);
    const [onCommit] = await releaseTags(workspace.rootDir, '--points-at', 'HEAD');
    const name = onCommit ? ReleaseName.fromTag(onCommit) : ReleaseName.next(Temporal.Now.instant(), tags);
    const notes = new ReleaseNotes({
        repo,
        tag: name.tag,
        previousTag: name.previousIn(tags),
        published,
        entries: new ReleaseEntries(published)
    });

    return { name, body: notes.body(), prerelease: !published.every((pkg) => isStable(pkg.version)) };
}
