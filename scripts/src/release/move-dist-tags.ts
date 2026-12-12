/* eslint-disable no-console -- CLI script */
import { execFile } from 'node:child_process';
import process from 'node:process';
import { promisify } from 'node:util';

import { forEachAsync } from 'es-toolkit';

import { CliFlags } from '#src/lib/CliFlags';
import { PUBLISHED_FLAGS, readPublished } from '#src/lib/published-packages';
import { Workspace } from '#src/lib/Workspace';
import { ReleaseGate } from '#src/release/ReleaseGate';

const run = promisify(execFile);

const flags = new CliFlags('vp run release:tags [options]', {
    ...PUBLISHED_FLAGS,
    'dry-run': { type: 'boolean', describe: 'Print each npm dist-tag command without running it' }
});

const argv = process.argv.slice(2);
if (flags.wantsHelp(argv)) {
    console.log(flags.help());
} else {
    const parsed = flags.parse(argv);
    const published = await readPublished(parsed);
    const { rootDir } = await Workspace.load(import.meta.dirname);
    const { distTags } = await ReleaseGate.read(rootDir);
    const commands = published.flatMap(({ name, version }) =>
        distTags.map((tag) => ['dist-tag', 'add', `${name}@${version}`, tag])
    );

    await forEachAsync(
        commands,
        async (command) => {
            if (!parsed['dry-run']) await run('npm', command);
            console.log(`npm ${command.join(' ')}`);
        },
        { concurrency: 1 }
    );
}
