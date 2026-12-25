import { StateFolder } from '@seedcord/cli-prompts';
import { WORDMARK } from '@seedcord/errors/internal';
import { isInteractive } from '@seedcord/utils/internal';

import { BaseCommand } from '#core/BaseCommand';
import { cliLogger } from '#core/cliLogger';
import { StepPrinter } from '#core/output/StepPrinter';
import { CliUsage } from '#core/usage/CliUsage';
import { profileReport, profileStdout } from '#ui/profile';
import { DevStore } from '#ui/stores/DevStore';

import { DevRunner } from './DevRunner';
import { DevSignals } from './DevSignals';
import { routeConsoleToLogs } from './routeConsoleToLogs';
import { runPlain } from './runPlain';

import type { Command, CommandUnknownOpts } from '@commander-js/extra-typings';

export class DevCommand extends BaseCommand {
    private readonly logger = cliLogger('Dev');

    constructor() {
        super('dev', 'Run the bot from the config file');
    }

    public register(program: Command): CommandUnknownOpts {
        return this.define(program).action(async () => {
            // keep this before dev starts because a bot can print logs on top of the question when it shuts down
            await CliUsage.ask(new StepPrinter({ command: this.name, labels: [], verbose: false }));

            profileStdout();
            const store = new DevStore();
            const stateFolder = StateFolder.inProject(process.cwd(), this.logger);
            const runner = DevRunner.create(store, stateFolder);

            try {
                // ink takes Ctrl-C itself in raw mode
                using _signals = DevSignals.own(() => void runner.quit());
                using _console = routeConsoleToLogs();
                if (isInteractive()) {
                    // don't statically import runDevApp because it
                    // loads react before seedcord build sets NODE_ENV
                    const { runDevApp } = await import('./runDevApp');
                    await runDevApp(store, runner, stateFolder);
                } else {
                    await runPlain(store, runner, process.stdin);
                }
            } catch (error: unknown) {
                this.logger.error(`${WORDMARK} dev failed`, error);
                process.exitCode = 1;
            }

            // the in-ui logs went with the unmount
            await this.printLogLocation();

            // ink's raw stdin and vite's dev server keep the event loop alive after teardown
            await CliUsage.exit();
        });
    }

    private async printLogLocation(): Promise<void> {
        this.logger.info(`${WORDMARK} dev stopped. logs: logs/`);

        const report = profileReport();
        if (report !== null) this.logger.info(report);

        // process.exit() discards whatever a piped stdout has not flushed
        await new Promise((resolve) => {
            process.stdout.write('', resolve);
        });
    }
}
