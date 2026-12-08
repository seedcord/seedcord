import { mkdtempDisposableSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { Command } from '@commander-js/extra-typings';
import { Envapter, FileSource } from 'envapt';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vite-plus/test';

import { BaseCommand } from '#core/BaseCommand';
import { CliUsage } from '#core/usage/CliUsage';

import type { CommandUnknownOpts } from '@commander-js/extra-typings';

class CrashingCommand extends BaseCommand {
    constructor() {
        super('build', 'Throw an error that is not a seedcord error', { needsProject: false });
    }

    public register(program: Command): CommandUnknownOpts {
        return this.define(program).action((_options, command) =>
            this.runQuietSteps(command, [], () => Promise.reject(new TypeError('boom')))
        );
    }
}

afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    Envapter.useSource(new FileSource());
});

describe('BaseCommand', () => {
    it('sends the usage event before it exits on an error that is not a seedcord error', async () => {
        const configHome = mkdtempDisposableSync(join(tmpdir(), 'seedcord-xdg-'));
        onTestFinished(() => configHome.remove());
        vi.stubEnv('XDG_CONFIG_HOME', configHome.path);
        vi.stubEnv('SEEDCORD_TELEMETRY_DEBUG', '1');
        Envapter.useSource(new FileSource());
        const stderr = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
        const exit = vi.spyOn(process, 'exit').mockImplementation(() => undefined as never);
        const program = new Command();
        new CrashingCommand().register(program);
        CliUsage.start('build');

        await program.parseAsync(['node', 'seedcord', 'build']);

        const eventCall = stderr.mock.calls.findIndex(([text]) => String(text).includes('"command": "build"'));
        expect(eventCall).toBeGreaterThanOrEqual(0);
        expect(exit).toHaveBeenCalledWith(1);
        expect(stderr.mock.invocationCallOrder[eventCall]).toBeLessThan(exit.mock.invocationCallOrder[0] ?? 0);
    });
});
