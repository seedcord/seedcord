/* eslint-disable no-console -- CLI script */
import { appendFile } from 'node:fs/promises';

import { Converters, Envapter } from 'envapt';

import { Workspace } from '#src/lib/Workspace';
import { ReleaseGate } from '#src/release/ReleaseGate';

Envapter.strict = true;

const env = Envapter.getRequiredAll({ BRANCH: Converters.String, GITHUB_OUTPUT: Converters.String });

const { rootDir } = await Workspace.load(import.meta.dirname);
const gate = await ReleaseGate.read(rootDir);
const skipReason = gate.skipReason(env.BRANCH);
if (skipReason !== undefined) console.log(`${skipReason} Skipping the publish.`);

await appendFile(
    env.GITHUB_OUTPUT,
    [
        `publish=${String(skipReason === undefined)}`,
        `update-dist-tags=${String(gate.tags.move.length + gate.tags.remove.length > 0)}`,
        `github-release=${String(gate.githubRelease)}`,
        ''
    ].join('\n')
);
