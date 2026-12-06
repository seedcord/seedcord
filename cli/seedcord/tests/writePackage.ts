import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export async function writePackage(root: string, name: string, manifest: object, entry: string): Promise<void> {
    const dir = join(root, 'node_modules', name);
    await mkdir(dir, { recursive: true });
    await writeFile(
        join(dir, 'package.json'),
        JSON.stringify({ name, version: '1.0.0', type: 'module', exports: './index.mjs', ...manifest })
    );
    await writeFile(join(dir, 'index.mjs'), entry);
}
