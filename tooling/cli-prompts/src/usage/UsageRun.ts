import { paint } from '@seedcord/errors';

import { Prompter } from '#src/Prompter';
import { unlessCancelled } from '#src/unlessCancelled';

import { seeWhatGetsSent } from './seeWhatGetsSent';
import { formatEvent, UsageReport } from './UsageReport';

import type { Ask, UsageConsent } from './UsageConsent';
import type { ProjectFacts, UsageReportOptions } from './UsageReport';

export const USAGE_ANSWER_LABEL = 'usage data';

export interface UsageOutput {
    line(text?: string): void;
    answer(label: string, shown: string): void;
}

export class UsageRun {
    private readonly report: UsageReport;
    private readonly version: string;

    constructor(
        private readonly consent: UsageConsent,
        options: UsageReportOptions,
        private readonly prompter = new Prompter()
    ) {
        this.report = new UsageReport(options);
        this.version = options.version;
    }

    public recordError(error: unknown): void {
        this.report.recordError(error);
    }

    public describeProject(facts: ProjectFacts): void {
        this.report.describeProject(facts);
    }

    // Ctrl+C here means skip the question. The command still has to run
    public async ask(first: Ask, output: UsageOutput): Promise<void> {
        await unlessCancelled(output, () => this.askOnce(first, output));
    }

    public finish(): Promise<void> {
        this.consent.refresh();
        return this.report.finish(this.consent);
    }

    private async askOnce(first: Ask, output: UsageOutput): Promise<void> {
        const asking = this.consent.asking(first);
        if (asking === 'none') return;
        if (asking === 'note') {
            output.line(
                `Want to help make seedcord better? Run ${paint.bold('seedcord telemetry enable')} to share anonymous usage data.`
            );
            output.line(seeWhatGetsSent(this.version));
            output.line();
            this.consent.noted();
            return;
        }
        const accepted = await this.askForConsent();
        output.answer(USAGE_ANSWER_LABEL, accepted ? 'yes' : 'no');
    }

    private async askForConsent(): Promise<boolean> {
        const answer = await this.prompter.select({
            message: [
                'Help make seedcord better?',
                'Anonymous usage data shows us which errors people run into, so we can fix the common ones first. Each command would send something like this:',
                // machineId shows as null because the CLI makes one only after a yes
                formatEvent(this.report.preview()),
                `It ${paint.italic('never')} includes your code, paths, tokens, or Discord ids. ${seeWhatGetsSent(this.version)}`,
                `Turn it off any time with ${paint.bold('seedcord telemetry disable')}.`
            ].join('\n'),
            choices: [
                { value: 'no', label: 'No thanks' },
                { value: 'yes', label: 'Yes, share anonymous usage data' }
            ]
        });
        const accepted = answer === 'yes';
        this.consent.answer(accepted);
        return accepted;
    }
}
