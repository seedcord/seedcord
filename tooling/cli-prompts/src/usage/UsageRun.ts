import { Prompter } from '#src/Prompter';
import { unlessCancelled } from '#src/unlessCancelled';

import { askForConsent, consentNote } from './askForConsent';
import { UsageReport } from './UsageReport';

import type { UsageConsent } from './UsageConsent';
import type { UsageReportOptions } from './UsageReport';

// the seedcord CLI passes 'note' so a first run never waits on a question. create-seedcord passes 'prompt'
type FirstAsk = 'prompt' | 'note';

export interface UsageOutput {
    line(text?: string): void;
    answer(label: string, shown: string): void;
}

export class UsageRun {
    public readonly report: UsageReport;

    constructor(
        private readonly consent: UsageConsent,
        options: UsageReportOptions,
        private readonly prompter = new Prompter()
    ) {
        this.report = new UsageReport(options);
    }

    // Ctrl+C here means skip the question. The command still has to run
    public async ask(firstAsk: FirstAsk, output: UsageOutput): Promise<void> {
        await unlessCancelled(output, () => this.askOnce(firstAsk, output));
    }

    public finish(): Promise<void> {
        return this.report.finish(this.consent);
    }

    private async askOnce(firstAsk: FirstAsk, output: UsageOutput): Promise<void> {
        const asking = this.consent.asking();
        if (asking === 'none') return;
        if (asking === 'note' && firstAsk === 'note') {
            for (const line of consentNote()) output.line(line);
            output.line();
            this.consent.noted();
            return;
        }
        const accepted = await this.report.untimed(() => askForConsent(this.prompter, this.consent, this.report));
        output.answer('usage data', accepted ? 'yes' : 'no');
    }
}
