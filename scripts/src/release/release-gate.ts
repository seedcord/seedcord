/* eslint-disable no-console -- CLI script */
import { appendFile } from 'node:fs/promises';

import { Converters, Envapter } from 'envapt';

import { Workspace } from '#src/lib/Workspace';
import { publishSkipReason } from '#src/release/publishSkipReason';

Envapter.strict = true;

const env = Envapter.getRequiredAll({ BRANCH: Converters.String, GITHUB_OUTPUT: Converters.String });

const { rootDir } = await Workspace.load(import.meta.dirname);
const skipReason = await publishSkipReason(rootDir, env.BRANCH);
if (skipReason !== undefined) console.log(`${skipReason} Skipping the publish.`);

await appendFile(env.GITHUB_OUTPUT, `publish=${String(skipReason === undefined)}\n`);
