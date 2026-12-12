/* eslint-disable no-console -- CLI script */
import { execFile } from 'node:child_process';
import process from 'node:process';
import { promisify } from 'node:util';

import { CliFlags } from '#src/lib/CliFlags';
import { PUBLISHED_FLAGS, readPublished } from '#src/lib/published-packages';
import { Workspace } from '#src/lib/Workspace';
import { ReleaseGate } from '#src/release/ReleaseGate';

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

async function tagsOf(name: string): Promise<string[]> {
    // justified: npm prints the dist-tags object as JSON
    return Object.keys(JSON.parse(await npm('view', name, 'dist-tags', '--json')) as Record<string, string>);
}

const argv = process.argv.slice(2);
if (flags.wantsHelp(argv)) {
    console.log(flags.help());
} else {
    const parsed = flags.parse(argv);
    const { rootDir } = await Workspace.load(import.meta.dirname);
    const gate = await ReleaseGate.read(rootDir);
    const { move, remove } = gate.tags;

    for (const { name, version } of await readPublished(parsed)) {
        // npm dist-tag rm throws when the package doesn't have that tag
        const present = remove.length > 0 ? await tagsOf(name) : [];
        const commands = [
            ...move.map((tag) => ['add', `${name}@${version}`, tag]),
            ...remove.filter((tag) => present.includes(tag)).map((tag) => ['rm', name, tag])
        ];

        for (const command of commands) {
            console.log(`npm dist-tag ${command.join(' ')}`);
            if (!parsed['dry-run']) await npm('dist-tag', ...command);
        }
    }
}
