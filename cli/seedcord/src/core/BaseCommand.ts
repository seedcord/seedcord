import { isSeedcordError } from '@seedcord/errors';

import { renderError } from '#core/output/renderError';
import { StepPrinter } from '#core/output/StepPrinter';
import { CliUsage } from '#core/usage/CliUsage';
import { isVerbose } from '#core/verbose';

import type { Command, CommandUnknownOpts } from '@commander-js/extra-typings';
import type { UsageCommand } from '@seedcord/cli-prompts';

async function exitFor(error: unknown): Promise<void> {
    CliUsage.recordError(error);
    if (isSeedcordError(error)) {
        process.exitCode = 1;
        return;
    }
    // process.exit skips the finish() in cli.ts. a crash still counts as a run
    await CliUsage.finish();
    process.exit(1);
}

interface CommandOptions {
    needsProject?: boolean;
    asksAboutUsage?: boolean;
}

export abstract class BaseCommand {
    public readonly needsProject: boolean;
    private readonly asksAboutUsage: boolean;

    constructor(
        public readonly name: UsageCommand,
        public readonly description: string,
        { needsProject = true, asksAboutUsage = true }: CommandOptions = {}
    ) {
        this.needsProject = needsProject;
        this.asksAboutUsage = asksAboutUsage;
    }

    public abstract register(program: Command): CommandUnknownOpts;

    protected define(program: Command): Command {
        return program.command(this.name).description(this.description);
    }

    protected async runSteps<Label extends string>(
        command: CommandUnknownOpts,
        labels: readonly Label[],
        run: (printer: StepPrinter<Label>) => Promise<void>
    ): Promise<void> {
        const printer = new StepPrinter({ command: this.name, labels, verbose: isVerbose(command) });
        printer.header();
        if (this.asksAboutUsage) await CliUsage.ask(printer);
        await this.runOn(printer, run);
    }

    protected runQuietSteps<Label extends string>(
        command: CommandUnknownOpts,
        labels: readonly Label[],
        run: (printer: StepPrinter<Label>) => Promise<void>
    ): Promise<void> {
        return this.runOn(
            new StepPrinter({ command: this.name, labels, verbose: isVerbose(command), rows: false }),
            run
        );
    }

    private async runOn<Label extends string>(
        printer: StepPrinter<Label>,
        run: (printer: StepPrinter<Label>) => Promise<void>
    ): Promise<void> {
        try {
            await run(printer);
        } catch (error: unknown) {
            printer.fail(error);
            await exitFor(error);
        }
    }

    // stdout holds only the json
    protected async runJson(command: CommandUnknownOpts, run: () => Promise<unknown>): Promise<void> {
        try {
            process.stdout.write(`${JSON.stringify(await run(), null, 2)}\n`);
        } catch (error: unknown) {
            process.stderr.write(renderError(error, { verbose: isVerbose(command), width: undefined }));
            await exitFor(error);
        }
    }
}
