import { readPreState } from '@changesets/pre';
import { readChangesets } from '@changesets/read';
import { pluralize } from '@seedcord/utils/internal';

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
        // exit mode counts as stable because the next cs:version writes stable versions
        const preTag = preState?.mode === 'pre' ? preState.tag : undefined;
        // in pre mode, cs:version moves each changeset it versions into pre/. they count as pending again once pre mode exits
        const pending = changesets.filter(({ id }) => preTag === undefined || !id.startsWith('pre/')).length;

        return new ReleaseGate(preTag !== undefined, pending, channelFor(preTag));
    }

    private constructor(
        private readonly inPreMode: boolean,
        private readonly pending: number,
        private readonly channel: AfterPublish
    ) {}

    get tags(): TagChanges {
        return this.channel.tags;
    }

    get githubRelease(): boolean {
        return this.channel.githubRelease;
    }

    skipReason(branch: string): string | undefined {
        if (this.pending > 0) {
            return `${String(this.pending)} ${pluralize(this.pending, 'changeset is', 'changesets are')} pending. Run vp run cs:version and push the result.`;
        }
        if (branch === 'next' && !this.inPreMode) {
            return "next isn't in changesets pre mode. Run vp run cs:enter on next.";
        }
        return undefined;
    }
}

function channelFor(preTag: string | undefined): AfterPublish {
    if (preTag === undefined) return CHANNELS.stable;
    if (isChannel(preTag)) return CHANNELS[preTag];
    throw new Error(
        `.changeset/pre.json has the tag ${preTag}, and ReleaseGate doesn't know what to do after it publishes. Add ${preTag} to CHANNELS in scripts/src/release/ReleaseGate.ts.`
    );
}
