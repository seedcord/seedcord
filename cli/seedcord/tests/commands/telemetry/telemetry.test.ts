import { mkdtempDisposableSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { SeedcordErrorCode } from '@seedcord/errors';
import { describe, expect, it, onTestFinished } from 'vite-plus/test';

import { tempProject } from '#tests/core/config/projectLoaderFixtures';
import { cliIn } from '#tests/runCli';

import type { CliResult } from '#tests/runCli';

// the developer's own saved answer and switches, and a CI runner's env, would change what these tests see.
// with SEEDCORD_TELEMETRY_DEBUG set, the CLI prints the event and doesn't post it, even after a test saves a yes
function shellEnv(extra: Record<string, string> = {}): NodeJS.ProcessEnv {
    const configHome = mkdtempDisposableSync(join(tmpdir(), 'seedcord-xdg-'));
    onTestFinished(() => configHome.remove());
    const { CI: _ci, GITHUB_ACTIONS: _actions, DO_NOT_TRACK: _dnt, SEEDCORD_TELEMETRY: _shell, ...env } = process.env;
    return { ...env, XDG_CONFIG_HOME: configHome.path, SEEDCORD_TELEMETRY_DEBUG: '1', ...extra };
}

function telemetry(projectDir: string, env: NodeJS.ProcessEnv, ...args: string[]): Promise<CliResult> {
    return cliIn(projectDir, ['telemetry', ...args], env);
}

// SEEDCORD_TELEMETRY_DEBUG prints the event as indented JSON on stderr
function debugEvent(stderr: string): unknown {
    const match = /^\{\n[\s\S]*?\n\}$/m.exec(stderr);
    if (match === null) throw new Error(`No event on stderr:\n${stderr}`);
    return JSON.parse(match[0]);
}

describe('seedcord telemetry', () => {
    it('prints off before the first enable, then saves each answer', async () => {
        const env = shellEnv();
        const project = tempProject();

        for (const [args, status] of [
            [[], 'off'],
            [['enable'], 'on'],
            [['status'], 'on'],
            [['disable'], 'off']
        ] as const) {
            const { stdout } = await telemetry(project, env, ...args);
            expect(stdout).toContain(`Anonymous usage data is ${status}.`);
        }

        const saved: unknown = JSON.parse(
            readFileSync(join(env.XDG_CONFIG_HOME ?? '', 'seedcord', 'telemetry.json'), 'utf8')
        );
        expect(saved).toEqual({ status: 'declined', version: 1 });
    });

    it('reports off after a yes in a project whose config sets telemetry to false', async () => {
        const env = shellEnv();
        const project = tempProject();
        writeFileSync(
            join(project, 'seedcord.config.ts'),
            "export default { instance: './bot.ts', telemetry: false };\n"
        );

        const { stdout } = await telemetry(project, env, 'enable');

        expect(stdout).toContain('off in this project');
    });

    it('names DO_NOT_TRACK when it turns telemetry off', async () => {
        const { stdout } = await telemetry(tempProject(), shellEnv({ DO_NOT_TRACK: 'true' }), 'enable');

        expect(stdout).toContain('off because DO_NOT_TRACK is set');
    });
});

describe('the usage event', () => {
    it('sends the code of the error that stopped the command', async () => {
        const { stderr } = await cliIn(
            tempProject(),
            ['codegen'],
            shellEnv({ SEEDCORD_TELEMETRY: '1', SEEDCORD_TELEMETRY_DEBUG: '1' })
        );

        expect(debugEvent(stderr)).toMatchObject({
            command: 'codegen',
            errorCodes: [SeedcordErrorCode.CliDependencyMissing],
            ranBy: expect.any(String) as unknown,
            machineId: null
        });
    });
});
