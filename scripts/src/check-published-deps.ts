/* eslint-disable no-console -- CLI script */
import { existsSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';

import { undeclaredImportsIn, unpassedPeers } from '#src/lib/published-deps';
import { Workspace } from '#src/lib/Workspace';

import type { PublishedManifest } from '#src/lib/published-deps';

const workspace = await Workspace.load(import.meta.dirname);
const published = workspace.published();
const problems: string[] = [];

for (const { dependent, dependency, peer } of unpassedPeers(published.map((one) => one.packageJson))) {
    problems.push(
        `${dependent} depends on ${dependency}, which peers on ${peer}. Add ${peer} to ${dependent}'s peerDependencies.`
    );
}

for (const { dir, relativeDir, packageJson } of published) {
    const manifest: PublishedManifest = packageJson;
    if (manifest.files?.includes('dist') !== true) continue;
    const dist = path.join(dir, 'dist');
    if (!existsSync(dist)) {
        throw new Error(`This check reads the built files in ${relativeDir}/dist. Run \`vp run build\` first.`);
    }

    for (const name of undeclaredImportsIn(manifest, dist)) {
        problems.push(
            `${packageJson.name}'s published files import ${name}. Add ${name} to its dependencies or peerDependencies.`
        );
    }
}

if (problems.length === 0) {
    console.log('Published dependency check passed.');
} else {
    console.error(`Published dependency check failed:\n${problems.map((problem) => `  • ${problem}`).join('\n')}`);
    process.exitCode = 1;
}
