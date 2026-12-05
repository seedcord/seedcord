import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterAll, describe, expect, it } from 'vite-plus/test';

import { ServerDevRuntime } from '#commands/dev/runtime/ServerDevRuntime';
import { scratchPath } from '#tests/scratchPath';

import { devConfigFor, devContextFor } from './devConfigFor';

const SCRATCH_ROOT = scratchPath('build-fixture');

const TSCONFIG = {
    compilerOptions: {
        target: 'es2022',
        module: 'esnext',
        moduleResolution: 'bundler',
        strict: true,
        paths: { '@lib/*': ['./src/lib/*'] }
    },
    include: ['src/**/*.ts']
};

async function writeProject(dir: string): Promise<void> {
    await mkdir(join(dir, 'src', 'lib'), { recursive: true });

    await writeFile(join(dir, 'package.json'), JSON.stringify({ name: 'dev-fixture', type: 'module' }));
    await writeFile(join(dir, 'tsconfig.json'), JSON.stringify(TSCONFIG));
    await writeFile(join(dir, 'seedcord.config.ts'), 'export default {};\n');
    await writeFile(join(dir, 'src', 'lib', 'util.ts'), 'export const aliased = (): string => "aliased";\n');
    await writeFile(
        join(dir, 'src', 'index.ts'),
        ["import { aliased } from '@lib/util';", '', 'export const value = aliased();', ''].join('\n')
    );
}

describe('dev runtime against a project that declares tsconfig paths', () => {
    const runtimes: ServerDevRuntime[] = [];

    afterAll(async () => {
        await Promise.all(runtimes.map((runtime) => runtime.stop()));
        await rm(SCRATCH_ROOT, { recursive: true, force: true });
    });

    it('resolves an aliased import through the module runner', async () => {
        await mkdir(SCRATCH_ROOT, { recursive: true });
        const dir = await mkdtemp(join(SCRATCH_ROOT, 'dev-'));
        await writeProject(dir);

        const config = devConfigFor(dir, 'index.ts');
        const runtime = new ServerDevRuntime(config);
        runtimes.push(runtime);

        await runtime.start(devContextFor(config));
        const { module } = await runtime.loadEntry();

        expect(module).toMatchObject({ value: 'aliased' });
    }, 60_000);
});
