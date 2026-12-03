import type { Command, CommandUnknownOpts } from '@commander-js/extra-typings';

export function addVerboseOption(program: Command): Command {
    return program.option(
        '--verbose',
        'Print the resolved config, full stack traces, and, for ask, the text of each matching section'
    );
}

// commander also reads program options written after the subcommand
export function isVerbose(command: CommandUnknownOpts): boolean {
    return command.optsWithGlobals().verbose === true;
}
