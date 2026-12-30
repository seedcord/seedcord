import { entriesOf, ORDER } from '#src/release/changelog-format';
import { ChangelogFile } from '#src/release/ChangelogFile';
import { withoutReference } from '#src/release/ChangelogRenderer';

import type { Bucket } from '#src/release/changelog-format';
import type { ReleasePackage } from '#src/release/release-packages';

type PackageChangelogs = Pick<ReleasePackage, 'name' | 'version' | 'changelog' | 'previous'>;

export interface ReleaseEntry {
    summary: string;
    packages: string[];
}

export class ReleaseEntries {
    private readonly buckets = new Map<Bucket, ReleaseEntry[]>();

    constructor(published: readonly PackageChangelogs[]) {
        for (const pkg of published) {
            const section = new ChangelogFile(pkg.changelog).sectionFor(pkg.version);
            if (section !== undefined) this.collect(section, pkg);
        }
    }

    get breaking(): ReleaseEntry[] {
        return this.buckets.get('breaking') ?? [];
    }

    get stable(): ReleaseEntry[] {
        return this.buckets.get('stable') ?? [];
    }

    get minor(): ReleaseEntry[] {
        return this.buckets.get('minor') ?? [];
    }

    get patch(): ReleaseEntry[] {
        return this.buckets.get('patch') ?? [];
    }

    private collect(section: string, { name, previous }: PackageChangelogs): void {
        const posted = postedEntries(previous?.changelog ?? '');

        for (const { bucket, text } of entriesOf(section)) {
            if (bucket === undefined || posted.has(withoutReference(text))) continue;

            this.add(bucket, text.slice(2), name);
        }
    }

    // one changeset can bump core as a minor and gateway as a patch
    private add(bucket: Bucket, summary: string, pkg: string): void {
        const found = this.find(summary);
        const entry = found?.entry ?? { summary, packages: [] };
        entry.packages.push(pkg);

        if (found && ORDER.indexOf(found.bucket) <= ORDER.indexOf(bucket)) return;
        if (found)
            this.buckets.set(
                found.bucket,
                (this.buckets.get(found.bucket) ?? []).filter((one) => one !== entry)
            );

        this.buckets.set(bucket, [...(this.buckets.get(bucket) ?? []), entry]);
    }

    private find(summary: string): { bucket: Bucket; entry: ReleaseEntry } | undefined {
        for (const [bucket, entries] of this.buckets) {
            const entry = entries.find((one) => one.summary === summary);
            if (entry) return { bucket, entry };
        }

        return undefined;
    }
}

function postedEntries(changelog: string): Set<string> {
    const prereleases = new ChangelogFile(changelog).prereleasesSinceStable();

    return new Set(prereleases.flatMap(entriesOf).map(({ text }) => withoutReference(text)));
}
