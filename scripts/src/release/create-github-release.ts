/* eslint-disable no-console -- CLI script */
import { execFile } from 'node:child_process';
import process from 'node:process';
import { promisify } from 'node:util';

import { Converters, Envapter } from 'envapt';

import { CliFlags } from '#src/lib/CliFlags';
import { GitHubApi } from '#src/lib/GitHubApi';
import { PUBLISHED_FLAGS, readPublished } from '#src/lib/published-packages';
import { Workspace } from '#src/lib/Workspace';
import { buildRelease } from '#src/release/buildRelease';

const run = promisify(execFile);
const flags = new CliFlags('vp run release:github [options]', {
    ...PUBLISHED_FLAGS,
    'dry-run': { type: 'boolean', describe: 'Print the release without creating it' }
});

const argv = process.argv.slice(2);
if (flags.wantsHelp(argv)) {
    console.log(flags.help());
} else {
    const parsed = flags.parse(argv);
    const { GITHUB_REPOSITORY: repo } = Envapter.getRequiredAll({ GITHUB_REPOSITORY: Converters.String });
    const workspace = await Workspace.load(import.meta.dirname);
    const { name, body, prerelease } = await buildRelease(workspace, await readPublished(parsed), repo);
    const { stdout } = await run('git', ['rev-parse', 'HEAD'], { cwd: workspace.rootDir });
    const release = { tag: name.tag, target: stdout.trim(), title: name.title, body, prerelease };

    if (parsed['dry-run']) {
        console.log({ ...release, body: `${String(body.length)} characters` });
    } else {
        // github passes an empty string when the repo is missing the secret
        const token = Envapter.get('GITHUB_TOKEN');
        if (!token) {
            throw new Error(
                'Add a RELEASE_TOKEN repository secret, a fine-grained token with Contents and Workflows read and write on this repo.'
            );
        }
        await new GitHubApi(repo, token).publishRelease(release);
        console.log(`Released ${name.tag}`);
    }
}
