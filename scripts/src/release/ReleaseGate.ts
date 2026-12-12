import { readPreState } from '@changesets/pre';
import { readChangesets } from '@changesets/read';
import { pluralize } from '@seedcord/utils/internal';

import type { NewChangeset, PreState } from '@changesets/types';

interface TagChanges {
    move: readonly string[];
    remove: readonly string[];
}

interface AfterPublish {
    tags: TagChanges;
    githubRelease: boolean;
}

// next doesn't move a tag because changesets already publishes each next prerelease under the next tag.
// a stable release removes rc. otherwise rc keeps pointing at the last release candidate
const CHANNELS = {
    stable: { tags: { move: ['next'], remove: ['rc'] }, githubRelease: true },
    rc: { tags: { move: ['latest', 'next'], remove: [] }, githubRelease: true },
    next: { tags: { move: [], remove: [] }, githubRelease: false }
} as const satisfies Record<string, AfterPublish>;

type Channel = keyof typeof CHANNELS;

const isChannel = (tag: string): tag is Channel => Object.hasOwn(CHANNELS, tag);

export class ReleaseGate {
    static async read(rootDir: string): Promise<ReleaseGate> {
        const [preState, changesets] = await Promise.all([readPreState(rootDir), readChangesets(rootDir)]);
        return new ReleaseGate(preTagOf(preState), changesets);
    }

    private constructor(
        private readonly preTag: string | undefined,
        private readonly changesets: readonly NewChangeset[]
    ) {}

    skipReason(branch: string): string | undefined {
        const pending = this.pendingCount();
        if (pending > 0) {
            return `${String(pending)} ${pluralize(pending, 'changeset is', 'changesets are')} pending. Run vp run cs:version and push the result.`;
        }
        if (branch === 'next' && this.preTag === undefined) {
            return "next isn't in changesets pre mode. Run vp run cs:enter on next.";
        }
        return undefined;
    }

    get tags(): TagChanges {
        return this.afterPublish().tags;
    }

    get githubRelease(): boolean {
        return this.afterPublish().githubRelease;
    }

    private afterPublish(): AfterPublish {
        const tag = this.preTag;
        if (tag === undefined) return CHANNELS.stable;
        if (!isChannel(tag)) {
            throw new Error(
                `.changeset/pre.json has the tag ${tag}, and ReleaseGate doesn't know what to do after it publishes. Add ${tag} to CHANNELS in scripts/src/release/ReleaseGate.ts.`
            );
        }
        return CHANNELS[tag];
    }

    // in pre mode, cs:version moves each changeset it versions into pre/. they count as pending again once pre mode exits
    private pendingCount(): number {
        if (this.preTag === undefined) return this.changesets.length;
        return this.changesets.filter(({ id }) => !id.startsWith('pre/')).length;
    }
}

// the gate treats `changeset pre exit` like a stable release because the next cs:version writes stable versions
function preTagOf(preState: PreState | undefined): string | undefined {
    return preState?.mode === 'pre' ? preState.tag : undefined;
}
