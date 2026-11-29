import 'reflect-metadata';

import { CommandMetadataKey, contributedUnits, folderInUse, isCommandClass } from '@seedcord/core/internal';
import { SeedcordErrorCode, isSeedcordError } from '@seedcord/errors';
import { SeedcordError, SeedcordTypeError, throwSingleOrAggregate } from '@seedcord/errors/internal';
import { asError } from '@seedcord/utils/internal';
import { ApplicationCommandType } from 'discord-api-types/v10';

import { ModuleExports } from './ModuleExports';

import type { ModuleLoader } from '#core/modules/ModuleLoader';
import type { ProjectFiles } from '#core/project/ProjectFiles';
import type { CommandCtor, CommandMeta } from '@seedcord/core/internal';
import type { HostPlugins, SeedcordInstance } from '@seedcord/types/internal';
import type { RESTPostAPIApplicationCommandsJSONBody } from 'discord-api-types/v10';

interface CommandClassFile {
    sourceFile: string;
    Command: CommandCtor;
}

function isApplicationCommand(json: unknown): json is RESTPostAPIApplicationCommandsJSONBody {
    if (typeof json !== 'object' || json === null) return false;
    const { name, type } = json as { name?: unknown; type?: unknown };
    if (typeof name !== 'string') return false;
    // chat-input omits type or sets ChatInput, context menus set User or Message
    return (
        type === undefined ||
        type === ApplicationCommandType.ChatInput ||
        type === ApplicationCommandType.User ||
        type === ApplicationCommandType.Message
    );
}

export interface FoundCommand {
    sourceFile: string;
    className: string;
    json: RESTPostAPIApplicationCommandsJSONBody;
    meta: CommandMeta;
}

function construct({ sourceFile, Command }: CommandClassFile): FoundCommand | SeedcordError | SeedcordTypeError {
    let json: unknown;
    try {
        json = new Command().component.toJSON();
    } catch (error: unknown) {
        const reason = asError(error).message;
        return new SeedcordError(SeedcordErrorCode.CliCommandConstructorThrew, [Command.name, sourceFile, reason], {
            cause: error
        });
    }

    if (!isApplicationCommand(json)) {
        return new SeedcordTypeError(SeedcordErrorCode.CliCommandNotACommand, [Command.name, sourceFile]);
    }
    // justified: isCommandClass checked this key before the walk yielded the class
    const meta = Reflect.getMetadata(CommandMetadataKey, Command) as CommandMeta;
    return { sourceFile, className: Command.name, json, meta };
}

export class CommandScanner {
    constructor(
        private readonly modules: ModuleLoader,
        private readonly files: ProjectFiles,
        private readonly plugins: Pick<SeedcordInstance[typeof HostPlugins], 'prepareCommands' | 'contributions'>
    ) {}

    // undefined for a bot without a commands folder or a contributed command
    public scan(commandsPath: string): Promise<FoundCommand[]>;
    public scan(commandsPath: string | null): Promise<FoundCommand[] | undefined>;
    public async scan(commandsPath: string | null): Promise<FoundCommand[] | undefined> {
        const found: CommandClassFile[] = [];
        const importFailures: unknown[] = [];
        // a barrel re-exports the same class object. a bot can also re-export what a plugin contributes
        const seen = new Set<unknown>();
        if (commandsPath !== null) {
            try {
                for await (const commandClass of this.commandClasses(this.files.layout.resolve(commandsPath), seen)) {
                    found.push(commandClass);
                }
            } catch (error: unknown) {
                // the first import that throws ends the walk because one generator yields every file. throwSingleOrAggregate reports it with the commands that failed to build
                importFailures.push(error);
            }
        }
        for (const contribution of this.plugins.contributions) {
            const { source, units } = contributedUnits(contribution, isCommandClass);
            for (const Command of units) {
                if (seen.has(Command)) continue;
                seen.add(Command);
                found.push({ sourceFile: source, Command });
            }
        }
        if (!folderInUse(commandsPath, found.length)) return undefined;

        const exports = new ModuleExports(this.modules.evaluated());
        const commands: FoundCommand[] = [];
        const problems: unknown[] = [];
        for (const { sourceFile, Command } of found) {
            const definingFile = exports.definingExport(Command)?.module.file ?? sourceFile;
            const built = construct({ sourceFile: definingFile, Command });
            if (isSeedcordError(built)) problems.push(built);
            else commands.push(built);
        }

        throwSingleOrAggregate([...problems, ...importFailures], SeedcordErrorCode.CliProblems);
        await this.plugins.prepareCommands(commands.map(({ json }) => json));
        return commands;
    }

    private async *commandClasses(folder: string, seen: Set<unknown>): AsyncGenerator<CommandClassFile> {
        for (const file of await this.files.modulePaths(folder)) {
            const imported = await this.modules.importModule<Record<string, unknown>>(file);
            for (const exported of Object.values(imported)) {
                if (seen.has(exported)) continue;
                seen.add(exported);
                // the commands directory holds helpers and constants too
                if (isCommandClass(exported)) yield { sourceFile: file, Command: exported };
            }
        }
    }
}
