/* eslint-disable no-console -- CLI script */
import { writeFile } from 'node:fs/promises';
import process from 'node:process';

import { CliFlags } from '#src/lib/CliFlags';
import { PUBLISHED_FLAGS, readPublished, readStatusReleases } from '#src/lib/published-packages';
import { Workspace } from '#src/lib/Workspace';
import { buildRelease } from '#src/release/buildRelease';

const flags = new CliFlags('vp run release:notes [options]', {
    ...PUBLISHED_FLAGS,
    repo: { type: 'string', describe: 'GitHub repo slug, defaulting to seedcord/seedcord' },
    out: { type: 'string', describe: 'File to write the release body to' }
});

async function main(): Promise<void> {
    const argv = process.argv.slice(2);
    if (flags.wantsHelp(argv)) {
        console.log(flags.help());
        return;
    }

    const parsed = flags.parse(argv);
    const workspace = await Workspace.load(import.meta.dirname);
    const flagged = parsed.published !== undefined || parsed['published-file'] !== undefined;
    const entries = flagged ? await readPublished(parsed) : await readStatusReleases(workspace);
    const { name, body } = await buildRelease(workspace, entries, parsed.repo ?? 'seedcord/seedcord');

    if (parsed.out === undefined) console.log(`${name.title}\n\n${body}`);
    else await writeFile(parsed.out, body, 'utf8');
}

await main();
