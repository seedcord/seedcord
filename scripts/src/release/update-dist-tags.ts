/* eslint-disable no-console -- CLI script */
import { execFile } from 'node:child_process';
import process from 'node:process';
import { promisify } from 'node:util';

import { forEachAsync } from 'es-toolkit';

import { CliFlags } from '#src/lib/CliFlags';
import { PUBLISHED_FLAGS, readPublished } from '#src/lib/published-packages';
import { Workspace } from '#src/lib/Workspace';
import { ReleaseGate } from '#src/release/ReleaseGate';

import type { PublishedPackage } from '#src/lib/published-packages';

const run = promisify(execFile);

const flags = new CliFlags('vp run release:tags [options]', {
    ...PUBLISHED_FLAGS,
    'dry-run': { type: 'boolean', describe: 'Print each npm dist-tag command without running it' }
});

async function currentTags(name: string): Promise<Set<string>> {
    const { stdout } = await run('npm', ['view', name, 'dist-tags', '--json']);
    // justified: npm prints the dist-tags object as JSON
    return new Set(Object.keys(JSON.parse(stdout) as Record<string, string>));
}

async function commandsFor({ name, version }: PublishedPackage, gate: ReleaseGate): Promise<string[][]> {
    const { move, remove } = gate.tags;
    const tagged = remove.length > 0 ? await currentTags(name) : new Set<string>();

    return [
        ...move.map((tag) => ['dist-tag', 'add', `${name}@${version}`, tag]),
        // npm dist-tag rm throws when the package doesn't have that tag
        ...remove.filter((tag) => tagged.has(tag)).map((tag) => ['dist-tag', 'rm', name, tag])
    ];
}

const argv = process.argv.slice(2);
if (flags.wantsHelp(argv)) {
    console.log(flags.help());
} else {
    const parsed = flags.parse(argv);
    const published = await readPublished(parsed);
    const { rootDir } = await Workspace.load(import.meta.dirname);
    const gate = await ReleaseGate.read(rootDir);
    const perPackage = await Promise.all(published.map((pkg) => commandsFor(pkg, gate)));

    await forEachAsync(
        perPackage.flat(),
        async (command) => {
            if (!parsed['dry-run']) await run('npm', command);
            console.log(`npm ${command.join(' ')}`);
        },
        { concurrency: 1 }
    );
}
