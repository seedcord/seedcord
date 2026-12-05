import { cp, mkdir, mkdtempDisposable, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { SeedcordErrorCode } from '@seedcord/errors';
import { describe, expect, it } from 'vite-plus/test';

import { linkPackages } from '#tests/edgeFolder';

import { copyFixture, FLAT_BOT, HTTP_BOT } from './fixtureCopy';
import { quickBuildRunner } from './quickBuildRunner';
import { smoke } from './smoke';

async function setPreload(projectDir: string, preload: string[]): Promise<void> {
    const configFile = join(projectDir, 'seedcord.config.ts');
    const source = await readFile(configFile, 'utf8');
    const entries = JSON.stringify(preload);
    await writeFile(configFile, source.replace('export default {', `export default {\n    preload: ${entries},`));
}

describe('preload in a built node bot', () => {
    it('imports each preload entry in order after the env loads and before the bot', async () => {
        await using temporary = await mkdtempDisposable(join(tmpdir(), 'seedcord-preload-build-'));
        const projectDir = join(temporary.path, 'project');
        await cp(HTTP_BOT, projectDir, { recursive: true, filter: (source) => !source.endsWith('dist') });
        await mkdir(join(projectDir, 'node_modules/@seedcord'), { recursive: true });
        await linkPackages(projectDir, ['typescript', 'envapt', '@seedcord/tsconfig', '@seedcord/http']);
        await mkdir(join(projectDir, 'node_modules/preload-probe'));
        await writeFile(
            join(projectDir, 'node_modules/preload-probe/package.json'),
            JSON.stringify({ name: 'preload-probe', type: 'module', exports: './index.js' })
        );
        await writeFile(join(projectDir, 'node_modules/preload-probe/index.js'), "console.log('fixture:package');\n");
        await setPreload(projectDir, ['./preload.ts', 'preload-probe']);
        await writeFile(
            join(projectDir, 'src/preload.ts'),
            "import { Envapter } from 'envapt';\nconsole.log('fixture:file', Envapter.get('PRELOAD_GREETING'));\n"
        );
        const bot = join(projectDir, 'src/bot.ts');
        await writeFile(bot, `console.log('fixture:bot');\n${await readFile(bot, 'utf8')}`);
        await writeFile(join(projectDir, '.env'), 'PRELOAD_GREETING=hi\n');
        await quickBuildRunner().run(projectDir);

        const output = await smoke('http', process.execPath, [join(projectDir, 'dist/index.mjs')]);

        const order = ['fixture:file hi', 'fixture:package', 'fixture:bot'].map((line) => output.indexOf(line));
        expect(order.every((at) => at >= 0)).toBe(true);
        expect(order).toEqual(order.toSorted((a, b) => a - b));
    });

    it('throws CliFileNotFound for a missing preload file', async () => {
        const projectDir = await copyFixture(FLAT_BOT);
        await setPreload(projectDir, ['./gone.ts']);

        await expect(quickBuildRunner().run(projectDir)).rejects.toMatchObject({
            code: SeedcordErrorCode.CliFileNotFound,
            message: expect.stringContaining('preload') as string
        });
    });
});
