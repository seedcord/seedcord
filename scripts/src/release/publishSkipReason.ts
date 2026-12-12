import { readPreState } from '@changesets/pre';
import { readChangesets } from '@changesets/read';
import { pluralize } from '@seedcord/utils/internal';

import { ReleaseChannel } from '#src/release/ReleaseChannel';

export async function publishSkipReason(rootDir: string, branch: string): Promise<string | undefined> {
    const [preState, changesets] = await Promise.all([readPreState(rootDir), readChangesets(rootDir)]);
    // the next cs:version writes stable versions once pre.json is in exit mode
    const preTag = preState?.mode === 'pre' ? preState.tag : undefined;

    // in pre mode, cs:version moves each changeset it versions into pre/. they count as pending again once pre mode exits
    const pending = changesets.filter(({ id }) => preTag === undefined || !id.startsWith('pre/')).length;
    if (pending > 0) {
        return `${String(pending)} ${pluralize(pending, 'changeset is', 'changesets are')} pending. Run vp run cs:version and push the result.`;
    }

    const channel = ReleaseChannel.forPreTag(preTag);
    return channel.branch === branch
        ? undefined
        : `${channel.label} publishes from ${channel.branch}, and this run is on ${branch}.`;
}
