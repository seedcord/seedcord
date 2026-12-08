/* eslint-disable no-console -- CLI script */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';

import { undeclaredImports, unpassedPeers } from '#src/lib/published-deps';
import { Workspace } from '#src/lib/Workspace';

import type { PublishedManifest } from '#src/lib/published-deps';

const DECLARATION_FILE = /\.d\.[cm]?ts$/;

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
        throw new Error(`This check reads the built types in ${relativeDir}/dist. Run \`vp run build\` first.`);
    }

    const files = readdirSync(dist, { recursive: true, encoding: 'utf8' }).filter((file) =>
        DECLARATION_FILE.test(file)
    );
    const missing = new Set(
        files.flatMap((file) => undeclaredImports(manifest, readFileSync(path.join(dist, file), 'utf8')))
    );
    for (const name of missing) {
        problems.push(
            `${packageJson.name}'s published types import ${name}. Add ${name} to its dependencies or peerDependencies.`
        );
    }
}

if (problems.length === 0) {
    console.log('Published dependency check passed.');
} else {
    console.error(`Published dependency check failed:\n${problems.map((problem) => `  • ${problem}`).join('\n')}`);
    process.exitCode = 1;
}
