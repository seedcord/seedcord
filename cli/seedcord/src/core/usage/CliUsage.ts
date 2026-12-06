import { join } from 'node:path';

import { isFirstPartyPlugin, StateFolder, UsageConsent, UsageRun } from '@seedcord/cli-prompts';
import { LoggerChannelRegistry } from '@seedcord/logger';

import { cliLogger } from '#core/cliLogger';
import { PackageManifest, PROJECT_FIELDS } from '#core/modules/PackageManifest';
import { version } from '#core/version';

import type { BuildTarget } from '#core/config/detectTarget';
import type { ProjectFacts, UsageCommand, UsageOutput } from '@seedcord/cli-prompts';
import type { LogSinkHandle } from '@seedcord/types';

const PLUGIN_SCOPE = '@seedcord/plugin-';

function transportOf(dependencies: readonly string[]): ProjectFacts['transport'] {
    if (dependencies.includes('@seedcord/gateway')) return 'gateway';
    return dependencies.includes('@seedcord/http') ? 'http' : null;
}

export function projectFacts(configDir: string, target: BuildTarget): ProjectFacts {
    const dependencies = PackageManifest.read(join(configDir, 'package.json')).dependencyNames(PROJECT_FIELDS);
    return {
        transport: transportOf(dependencies),
        runtime: target.kind,
        plugins: dependencies
            .flatMap((name) => (name.startsWith(PLUGIN_SCOPE) ? [name.slice(PLUGIN_SCOPE.length)] : []))
            .filter(isFirstPartyPlugin)
    };
}

export class CliUsage {
    private static active: CliUsage | undefined;
    private static userConsent: UsageConsent | undefined;
    private finished: Promise<void> | undefined;

    private constructor(
        private readonly command: UsageCommand,
        private readonly run: UsageRun,
        private readonly logs: LogSinkHandle
    ) {}

    public static start(command: UsageCommand): void {
        const run = new UsageRun(CliUsage.consent, { command, version });
        // under seedcord dev the bot's errors reach the CLI only as log records, on edge too
        const logs = LoggerChannelRegistry.instance.installSink({
            kind: 'capture',
            onLog: ({ level, args = [] }) => {
                if (level !== 'error') return;
                for (const arg of args) run.report.recordError(arg);
            }
        });
        CliUsage.active = new CliUsage(command, run, logs);
    }

    // the question reads as part of the command because BaseCommand calls this under the header
    public static async ask(output: UsageOutput): Promise<void> {
        await CliUsage.active?.askOnce(output);
    }

    // a second instance doesn't reread the saved answer. The run would still send the event after `seedcord telemetry disable`
    public static get consent(): UsageConsent {
        CliUsage.userConsent ??= new UsageConsent(StateFolder.forUser(cliLogger('Telemetry')));
        return CliUsage.userConsent;
    }

    public static recordError(error: unknown): void {
        CliUsage.active?.run.report.recordError(error);
    }

    public static describeProject(facts: ProjectFacts, telemetry: boolean): void {
        CliUsage.active?.run.report.describeProject(facts);
        if (!telemetry) CliUsage.consent.turnOffForProject();
    }

    // dev calls this itself because it ends with process.exit()
    public static finish(): Promise<void> {
        return CliUsage.active?.finishOnce() ?? Promise.resolve();
    }

    private async askOnce(output: UsageOutput): Promise<void> {
        // don't ask on top of the command that sets the answer
        if (this.command !== 'telemetry') await this.run.ask('note', output);
    }

    private finishOnce(): Promise<void> {
        this.finished ??= this.send();
        return this.finished;
    }

    private async send(): Promise<void> {
        this.logs.dispose();
        await this.run.finish();
    }
}
