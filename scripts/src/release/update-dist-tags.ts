/* eslint-disable no-console -- CLI script */
import { execFile } from 'node:child_process';
import process from 'node:process';
import { promisify } from 'node:util';

import { CliFlags } from '#src/lib/CliFlags';
import { PUBLISHED_FLAGS, readPublished } from '#src/lib/published-packages';
import { DistTags } from '#src/release/DistTags';

const run = promisify(execFile);

// the root devEngines field requires node ^26.14. that node ships npm 11.21, the first npm that can change a
// dist-tag with OIDC
async function npm(...args: string[]): Promise<string> {
    const { stdout } = await run('npm', args);
    return stdout;
}

const flags = new CliFlags('vp run release:tags [options]', {
    ...PUBLISHED_FLAGS,
    'dry-run': { type: 'boolean', describe: 'Print each npm dist-tag command without running it' }
});

const argv = process.argv.slice(2);
if (flags.wantsHelp(argv)) {
    console.log(flags.help());
} else {
    const parsed = flags.parse(argv);
    const tags = new DistTags(npm);

    for (const pkg of await readPublished(parsed)) {
        for (const change of await tags.update(pkg, { dryRun: parsed['dry-run'] })) {
            console.log(`npm dist-tag ${change.join(' ')}`);
        }
    }
}
