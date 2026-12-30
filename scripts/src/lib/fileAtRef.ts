import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);

export async function fileAtRef(cwd: string, ref: string, file: string): Promise<string | undefined> {
    const { stdout: found } = await run('git', ['ls-tree', '--name-only', ref, '--', file], { cwd });
    if (found === '') return undefined;

    const { stdout } = await run('git', ['show', `${ref}:${file}`], { cwd });
    return stdout;
}
