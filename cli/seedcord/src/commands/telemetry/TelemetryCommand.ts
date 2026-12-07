import { seeWhatGetsSent } from '@seedcord/cli-prompts';
import { isSeedcordError, paint, SeedcordErrorCode } from '@seedcord/errors';

import { BaseCommand } from '#core/BaseCommand';
import { ProjectLoader } from '#core/config/ProjectLoader';
import { openModuleLoader } from '#core/modules/openModuleLoader';
import { startupShell } from '#core/ShellMode';
import { CliUsage } from '#core/usage/CliUsage';
import { version } from '#core/version';

import type { StepPrinter } from '#core/output/StepPrinter';
import type { Command, CommandUnknownOpts } from '@commander-js/extra-typings';
import type { ConsentReason } from '@seedcord/cli-prompts';

const TURN_ON = `Turn it on with ${paint.bold('seedcord telemetry enable')}.`;

interface StatusLines {
    status: string;
    next?: string;
}

const STATUS = {
    accepted: {
        status: 'on. Thanks for helping.',
        next: `Turn it off with ${paint.bold('seedcord telemetry disable')}.`
    },
    declined: { status: 'off.', next: TURN_ON },
    unanswered: { status: 'off.', next: TURN_ON },
    doNotTrack: { status: `off because ${paint.bold('DO_NOT_TRACK')} is set.` },
    shellOff: { status: `off because ${paint.bold('SEEDCORD_TELEMETRY')} turns it off in your shell or .env.` },
    shellOn: { status: `on because ${paint.bold('SEEDCORD_TELEMETRY')} turns it on in your shell or .env.` },
    projectOff: { status: `off in this project because its seedcord config sets ${paint.bold('telemetry: false')}.` }
} satisfies Record<ConsentReason, StatusLines>;

export class TelemetryCommand extends BaseCommand {
    constructor() {
        // it doesn't ask about usage data because people run it to turn usage data on or off
        super('telemetry', 'Show, turn on, or turn off anonymous usage data', {
            needsProject: false,
            asksAboutUsage: false
        });
    }

    public register(program: Command): CommandUnknownOpts {
        const telemetry = this.define(program);
        telemetry
            .command('status', { isDefault: true })
            .description('Show whether the CLI sends anonymous usage data')
            .action((_options, command) => this.print(command));
        telemetry
            .command('enable')
            .description('Send anonymous usage data from the CLI')
            .action((_options, command) => this.print(command, true));
        telemetry
            .command('disable')
            .description('Stop sending anonymous usage data from the CLI')
            .action((_options, command) => this.print(command, false));
        return telemetry;
    }

    private print(command: CommandUnknownOpts, answer?: boolean): Promise<void> {
        return this.runSteps(command, [], async (printer) => {
            if (answer !== undefined) CliUsage.consent.answer(answer);
            await this.readProjectSetting(printer);
            const shown: StatusLines = STATUS[CliUsage.consent.reason()];
            printer.line(`Anonymous usage data is ${shown.status}`);
            if (shown.next !== undefined) printer.line(shown.next);
            printer.line(seeWhatGetsSent(version));
            printer.line();
        });
    }

    private async readProjectSetting(printer: StepPrinter<never>): Promise<void> {
        try {
            // readConfig hands the telemetry key to CliUsage. The status then matches what dev and build send
            await using _loaded = await new ProjectLoader(openModuleLoader, startupShell).readConfig();
        } catch (error: unknown) {
            // seedcord telemetry also runs outside a project
            if (isSeedcordError(error, undefined, SeedcordErrorCode.CliConfigNotFound)) return;
            printer.warn(
                `The project's seedcord config didn't load, so this status ignores its ${paint.bold('telemetry')} key.`
            );
            printer.fail(error);
        }
    }
}
