import { createInterface } from 'node:readline';

import { SeedcordErrorCode } from '@seedcord/errors';
import { SeedcordError } from '@seedcord/errors/internal';
import { debounce } from 'es-toolkit/function/debounce';

import { cliLogger } from '#core/cliLogger';

import type { DevStore } from '#ui/stores/DevStore';
import type { DevRunner } from './DevRunner';
import type { Readable } from 'node:stream';
import type { Promisable } from 'type-fest';

type Command = (runner: DevRunner) => Promisable<void>;

const logger = cliLogger('Dev');

const COMMAND_SAVES_QUIET_MS = 2000;

const RESTART_LINE = JSON.stringify({ do: 'restart' });

const COMMANDS = new Map<unknown, Command>([
    ['restart', (runner) => runner.restart()],
    ['codegen', (runner) => runner.writeTypes()],
    ['disconnect', (runner) => runner.disconnect()],
    ['quit', (runner) => runner.quit()]
]);

function commandOn(line: string): Command | undefined {
    try {
        return COMMANDS.get((JSON.parse(line) as { do?: unknown } | null)?.do);
    } catch {
        return undefined;
    }
}

function leaveToRun(command: Promisable<void>): void {
    void Promise.resolve(command).catch(() => undefined); // no reason to handle the rejection here
}

// runs dev without the TUI, answering the prompts nobody is there to press a key for
export async function runPlain(store: DevStore, runner: DevRunner, input: Readable): Promise<void> {
    const refreshCommands = debounce(() => runner.refreshCommands(true), COMMAND_SAVES_QUIET_MS);
    let promptedFiles: string[] | null = null;
    let failure: Error | undefined;
    let shownError: Error | null = null;
    let started = false;

    const answer = (): void => {
        const { phase, changeNeeds, commandUpdatePrompt, error } = store.getState();
        if (commandUpdatePrompt !== promptedFiles) {
            promptedFiles = commandUpdatePrompt;
            if (promptedFiles) refreshCommands();
            else refreshCommands.cancel();
        }
        if (phase === 'running') started = true;
        if (changeNeeds === 'restart') {
            logger.info('Restarting to pick up the change');
            leaveToRun(runner.restart());
        } else if (changeNeeds === 'quit') {
            // an agent can read the exit code and start dev again
            failure ??= new SeedcordError(SeedcordErrorCode.CliDevQuitRequired);
            leaveToRun(runner.quit());
        } else if (phase === 'error' && error !== null) {
            // agents and CI read the exit code of a bot that failed startup
            if (!started) {
                failure ??= error;
                leaveToRun(runner.quit());
            } else if (error !== shownError) {
                shownError = error;
                logger.warn(`The bot failed to restart. Fix the error, then send ${RESTART_LINE}`, error);
            }
        }
    };

    // terminal mode would take ctrl-c away from DevSignals
    using lines = createInterface({ input, terminal: false });
    lines.on('line', (line) => {
        const command = commandOn(line);
        if (command) leaveToRun(command(runner));
        else logger.warn(`Ignoring stdin line: ${line}`);
    });

    store.on('change', answer);
    try {
        await runner.run();
    } finally {
        refreshCommands.cancel();
        store.off('change', answer);
    }
    if (failure) throw failure;
}
