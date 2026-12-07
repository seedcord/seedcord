import { Command } from '@commander-js/extra-typings';
import { isSeedcordError } from '@seedcord/errors';
import { installNodeConsole } from '@seedcord/logger/node';

import { AskCommand } from '#commands/ask/AskCommand';
import { BuildCommand } from '#commands/build/BuildCommand';
import { CodegenCommand } from '#commands/codegen/CodegenCommand';
import { CommandsCommand } from '#commands/commands/CommandsCommand';
import { DevCommand } from '#commands/dev/DevCommand';
import { EmojisCommand } from '#commands/emojis/EmojisCommand';
import { MakeCommand } from '#commands/make/MakeCommand';
import { TelemetryCommand } from '#commands/telemetry/TelemetryCommand';
import { cliLogger } from '#core/cliLogger';
import { renderError } from '#core/output/renderError';
import { widthOf } from '#core/output/terminal';
import { assertProjectInstall } from '#core/project/assertProjectInstall';
import { warnOnCoreCopies } from '#core/project/warnOnCoreCopies';
import { CliUsage } from '#core/usage/CliUsage';
import { addVerboseOption, isVerbose } from '#core/verbose';
import { version } from '#core/version';

async function main(): Promise<void> {
    installNodeConsole();

    const program = addVerboseOption(new Command().name('seedcord').description('seedcord CLI').version(version));

    const commands = [
        new AskCommand(),
        new DevCommand(),
        new BuildCommand(),
        new CodegenCommand(),
        new CommandsCommand(),
        new EmojisCommand(),
        new MakeCommand(),
        new TelemetryCommand()
    ];

    for (const command of commands) {
        const registered = command.register(program);
        // runs before the project checks so the run records the codes they throw
        registered.hook('preAction', () => CliUsage.start(command.name));
        if (command.needsProject) {
            registered.hook('preAction', () => {
                assertProjectInstall(process.cwd(), import.meta.dirname);
                warnOnCoreCopies(process.cwd());
            });
        }
    }

    try {
        await program.parseAsync(process.argv);
    } catch (error: unknown) {
        CliUsage.recordError(error);
        if (!isSeedcordError(error)) throw error;
        process.stderr.write(renderError(error, { verbose: isVerbose(program), width: widthOf(process.stderr) }));
        process.exitCode = 1;
    } finally {
        await CliUsage.finish();
    }
}

void main().catch(async (error) => {
    cliLogger('CLI').error('Unexpected CLI error', error);
    await CliUsage.exit(1);
});
