import { execFile } from 'node:child_process';
import { join } from 'node:path';
import { promisify } from 'node:util';

export const run = promisify(execFile);
export const PACKAGE_DIR = join(import.meta.dirname, '..');
export const BIN = join(PACKAGE_DIR, 'bin', 'seedcord.mjs');

export interface CliResult {
    code: number;
    stdout: string;
    stderr: string;
}

// pass env to keep the developer's own shell vars out of a run
export async function cliIn(projectDir: string, args: string[], env?: NodeJS.ProcessEnv): Promise<CliResult> {
    return run(process.execPath, [BIN, ...args], { cwd: projectDir, ...(env && { env }) }).then(
        (ok) => ({ code: 0, stdout: ok.stdout, stderr: ok.stderr }),
        (failed: CliResult) => ({ code: failed.code, stdout: failed.stdout, stderr: failed.stderr })
    );
}
