import { mkdtempDisposableSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { SeedcordErrorCode } from '@seedcord/errors';
import { SeedcordError } from '@seedcord/errors/internal';
import { LoggerChannelRegistry } from '@seedcord/logger';
import { Envapter, FileSource } from 'envapt';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vite-plus/test';

import { cliLogger } from '#core/cliLogger';
import { ProjectLoader } from '#core/config/ProjectLoader';
import { realPath } from '#core/project/realPath';
import { CliUsage, projectFacts } from '#core/usage/CliUsage';
import { ShellMode } from '#src/core/ShellMode';
import { MINIMAL, stubModulesExporting, tempProject } from '#tests/core/config/projectLoaderFixtures';

afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    Envapter.useSource(new FileSource());
});

function projectWithDependencies(dependencies: Record<string, string>, devDependencies = {}): string {
    const dir = mkdtempDisposableSync(join(tmpdir(), 'seedcord-facts-'));
    onTestFinished(() => dir.remove());
    writeFileSync(join(dir.path, 'package.json'), JSON.stringify({ dependencies, devDependencies }));
    return dir.path;
}

describe('projectFacts', () => {
    it('reads the transport and each first-party plugin once from package.json', () => {
        const dir = projectWithDependencies(
            {
                '@seedcord/http': '^1.0.0',
                '@seedcord/plugin-kysely': '^1.0.0',
                '@seedcord/plugin-someone-elses': '^1.0.0',
                '@acme/plugin-tasks': '^1.0.0'
            },
            { '@seedcord/plugin-kysely': '^1.0.0' }
        );

        expect(projectFacts(dir, { kind: 'edge', cloudflareConfig: realPath(dir), viteRoot: realPath(dir) })).toEqual({
            transport: 'http',
            runtime: 'edge',
            plugins: ['kysely']
        });
    });

    it('reads null for a project without a seedcord transport', () => {
        expect(projectFacts(projectWithDependencies({}), { kind: 'server' }).transport).toBeNull();
    });
});

describe('CliUsage', () => {
    it("exits with a failed command's exit code", async () => {
        const exit = vi.spyOn(process, 'exit').mockImplementation(() => undefined as never);
        onTestFinished(() => {
            exit.mockRestore();
            process.exitCode = undefined;
        });
        process.exitCode = 1;

        await CliUsage.exit();

        // node exits with 0 when process.exit() gets an explicit undefined
        expect(exit).toHaveBeenCalledExactlyOnceWith(1);
    });

    it('records the code of a logged error that the CLI rebuilt from workerd under seedcord dev', async () => {
        const configHome = mkdtempDisposableSync(join(tmpdir(), 'seedcord-xdg-'));
        onTestFinished(() => configHome.remove());
        vi.stubEnv('XDG_CONFIG_HOME', configHome.path);
        vi.stubEnv('SEEDCORD_TELEMETRY_DEBUG', '1');
        Envapter.useSource(new FileSource());
        const stderr = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
        CliUsage.start('dev');

        LoggerChannelRegistry.instance.dispatch({
            level: 'error',
            message: 'handler failed',
            label: 'Bot',
            channel: 'errors',
            timestamp: Date.now(),
            args: [Object.assign(new Error('revived'), { code: SeedcordErrorCode.PortInUse })]
        });
        await CliUsage.finish();

        const event: unknown = JSON.parse(String(stderr.mock.calls.at(-1)?.[0]));
        expect(event).toMatchObject({ command: 'dev', errorCodes: [SeedcordErrorCode.PortInUse] });
    });

    it("records the code of an error that the CLI's own logger writes, like dev's failure catch", async () => {
        const configHome = mkdtempDisposableSync(join(tmpdir(), 'seedcord-xdg-'));
        onTestFinished(() => configHome.remove());
        vi.stubEnv('XDG_CONFIG_HOME', configHome.path);
        vi.stubEnv('SEEDCORD_TELEMETRY_DEBUG', '1');
        Envapter.useSource(new FileSource());
        const stderr = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
        vi.spyOn(process.stdout, 'write').mockReturnValue(true);
        CliUsage.start('dev');

        cliLogger('Dev').error('dev failed', new SeedcordError(SeedcordErrorCode.PortInUse, [3000, 'dev.port']));
        await CliUsage.finish();

        const event = stderr.mock.calls.map(([text]) => String(text)).find((text) => text.startsWith('{\n'));
        expect(JSON.parse(event ?? '{}')).toMatchObject({ errorCodes: [SeedcordErrorCode.PortInUse] });
    });

    it('turns usage data off for a project with telemetry false when a later project check fails', async () => {
        vi.stubEnv('DO_NOT_TRACK', undefined);
        vi.stubEnv('SEEDCORD_TELEMETRY', undefined);
        Envapter.useSource(new FileSource());
        onTestFinished(() => CliUsage.consent.applyProjectSetting(true));
        const projectDir = tempProject();
        writeFileSync(join(projectDir, 'seedcord.config.ts'), '');
        const { open } = stubModulesExporting({ ...MINIMAL, telemetry: false });
        const failingCheck = (): never => {
            throw new Error('check failed');
        };

        await expect(new ProjectLoader(open, new ShellMode()).readConfig(projectDir, failingCheck)).rejects.toThrow(
            'check failed'
        );

        expect(CliUsage.consent.reason()).toBe('projectOff');
    });
});
