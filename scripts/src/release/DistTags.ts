import { ReleaseChannel } from '#src/release/ReleaseChannel';

import type { PublishedPackage } from '#src/lib/published-packages';

export class DistTags {
    constructor(private readonly npm: (...args: string[]) => Promise<string>) {}

    async update({ name, version }: PublishedPackage, { dryRun }: { dryRun: boolean }): Promise<string[][]> {
        const { move, remove } = ReleaseChannel.of(version).tags;
        // npm dist-tag rm throws when the package doesn't have that tag
        const present = remove.length > 0 ? await this.tagsOf(name) : [];
        const changes = [
            ...move.map((tag) => ['add', `${name}@${version}`, tag]),
            ...remove.filter((tag) => present.includes(tag)).map((tag) => ['rm', name, tag])
        ];

        if (!dryRun) {
            for (const change of changes) await this.npm('dist-tag', ...change);
        }
        return changes;
    }

    private async tagsOf(name: string): Promise<string[]> {
        const printed = await this.npm('view', name, 'dist-tags', '--json');
        // justified: npm prints the dist-tags object as JSON
        return Object.keys(JSON.parse(printed) as Record<string, string>);
    }
}
