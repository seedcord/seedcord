import { ApplicationCommandOptionType, ApplicationCommandType, Locale } from 'discord-api-types/v10';
import { sumBy } from 'es-toolkit/math/sumBy';
import { z } from 'zod';

import { countCharacters } from '#src/discord/limits';
import { requestBody } from '#src/discord/spec/requestBody';

import { broken, reports, required } from './problems';

import type { Broken } from './problems';
import type {
    APIApplicationCommandBasicOption,
    APIApplicationCommandOption,
    RESTPostAPIChatInputApplicationCommandsJSONBody,
    RESTPostAPIContextMenuApplicationCommandsJSONBody,
    RESTPostAPIPrimaryEntryPointApplicationCommandJSONBody
} from 'discord-api-types/v10';
import type { ExcludeStrict } from 'type-fest';

type TypedCommandBody =
    | RESTPostAPIContextMenuApplicationCommandsJSONBody
    | RESTPostAPIPrimaryEntryPointApplicationCommandJSONBody;
type SentCommand = RESTPostAPIChatInputApplicationCommandsJSONBody | TypedCommandBody;

export type CommandOption = APIApplicationCommandOption;
export type ValueOption = APIApplicationCommandBasicOption;
type ChatCommandBody = RESTPostAPIChatInputApplicationCommandsJSONBody & {
    type: ApplicationCommandType.ChatInput;
};
export type CommandBody = ChatCommandBody | TypedCommandBody;

// https://docs.discord.com/developers/interactions/application-commands#application-command-object-application-command-naming
const NAME = /^[-_'\p{L}\p{N}\p{sc=Deva}\p{sc=Thai}]{1,32}$/u;
const MAX_CHARACTERS = 8000;
const LANGUAGES = new Set<string>(Object.values(Locale));

export const command = requestBody<SentCommand>('ApplicationCommandCreateRequest')
    // Discord treats a command without a type as a slash command
    .transform(
        // justified: a spread of a union loses its members, and the type is always set here
        (body): CommandBody =>
            ('type' in body && body.type !== undefined
                ? body
                : { ...body, type: ApplicationCommandType.ChatInput }) as CommandBody
    )
    .check(reports(commandProblems));

export const commandList = z.array(command).check(
    reports(function* (commands): Broken {
        const seen = new Set<string>();
        for (const [index, { type, name }] of commands.entries()) {
            const key = `${String(type)}:${name}`;
            if (seen.has(key)) {
                yield broken(
                    [index],
                    'APPLICATION_COMMANDS_DUPLICATE_NAME',
                    'Application command names must be unique'
                );
            }
            seen.add(key);
        }
    })
);

type Translations = Readonly<Record<string, string | null | undefined>> | null | undefined;

interface CommandText {
    readonly name: string;
    readonly name_localizations?: Translations;
    readonly description?: string | undefined;
    readonly description_localizations?: Translations;
    readonly value?: string | number;
    // Discord's spec also allows null for these two
    readonly options?: readonly CommandText[] | null | undefined;
    readonly choices?: readonly CommandText[] | null | undefined;
}

// Discord counts the longest translation of each field
function sizeOf({ name, description = '', value = '', options, choices, ...localized }: CommandText): number {
    const longest = (text: string, translations: Translations): number =>
        Math.max(...[text, ...Object.values(translations ?? {})].map(countCharacters));
    return (
        longest(name, localized.name_localizations) +
        longest(description, localized.description_localizations) +
        countCharacters(String(value)) +
        sumBy([...(options ?? []), ...(choices ?? [])], sizeOf)
    );
}

function* commandProblems(body: CommandBody): Broken {
    if (sizeOf(body) > MAX_CHARACTERS) {
        yield broken([], 'APPLICATION_COMMAND_TOO_LARGE', 'Command exceeds maximum size (8000)');
    }
    yield* languageProblems(body, []);
    if (body.type === ApplicationCommandType.PrimaryEntryPoint) return;
    if (body.type !== ApplicationCommandType.ChatInput) {
        yield* menuProblems(body);
        return;
    }
    yield* nameProblems(body.name, ['name']);
    // Discord doesn't include the language in this error
    for (const name of translationsOf(body).values()) yield* nameProblems(name, ['name_localizations']);
    if (!body.description) yield required(['description']);
    yield* optionProblems(body.options ?? [], ['options']);
}

function* menuProblems(body: RESTPostAPIContextMenuApplicationCommandsJSONBody): Broken {
    if ('description' in body && body.description) {
        yield broken(
            ['description'],
            'APPLICATION_COMMAND_CONTEXT_MENU_DESCRIPTION_INVALID',
            'Context menu commands cannot have description'
        );
    }
    if ('options' in body && Array.isArray(body.options) && body.options.length > 0) {
        yield broken(
            ['options'],
            'APPLICATION_COMMAND_CONTEXT_MENU_OPTIONS_INVALID',
            'Context menu commands cannot have options'
        );
    }
}

function* languageProblems(text: CommandText, path: readonly PropertyKey[]): Broken {
    for (const field of ['name_localizations', 'description_localizations'] as const) {
        for (const language of Object.keys(text[field] ?? {})) {
            if (LANGUAGES.has(language)) continue;
            const message = `Value "${language}" is not a valid enum value.`;
            yield broken([...path, field, language], 'ENUM_TYPE_COERCE', message);
        }
    }
    for (const field of ['options', 'choices'] as const) {
        for (const [index, inner] of (text[field] ?? []).entries()) {
            yield* languageProblems(inner, [...path, field, index]);
        }
    }
}

function translationsOf({ name_localizations: names }: CommandText): Map<string, string> {
    return new Map(Object.entries(names ?? {}).flatMap(([language, name]) => (name ? [[language, name]] : [])));
}

function* nameProblems(name: string, path: readonly PropertyKey[]): Broken {
    if (!NAME.test(name)) {
        yield broken(path, 'STRING_TYPE_REGEX', 'String value did not match validation regex.');
    } else if (name !== name.toLowerCase()) {
        yield broken(path, 'APPLICATION_COMMAND_INVALID_NAME', 'Command name is invalid');
    }
}

function* optionProblems(options: readonly CommandOption[], path: readonly PropertyKey[]): Broken {
    const names = new Set<string>();
    let sawOptional = false;
    for (const [index, option] of options.entries()) {
        const at = [...path, index];
        yield* nameProblems(option.name, [...at, 'name']);
        for (const [language, name] of translationsOf(option)) {
            yield* nameProblems(name, [...at, 'name_localizations', language]);
        }
        if (names.has(option.name)) {
            yield broken(at, 'APPLICATION_COMMAND_OPTIONS_NAME_INVALID', 'Option name already exists in list');
        }
        names.add(option.name);
        if (isSubcommand(option) !== isSubcommand(options[0] ?? option)) {
            yield broken(
                at,
                'APPLICATION_COMMAND_OPTIONS_TYPE_INVALID',
                'Sub-command and sub-command group option types are mutually exclusive to all other types'
            );
        } else if (option.required && sawOptional) {
            yield broken(
                at,
                'APPLICATION_COMMAND_OPTIONS_REQUIRED_INVALID',
                'Required options must be placed before non-required options'
            );
        }
        sawOptional ||= !option.required;
        if ('options' in option) yield* optionProblems(option.options ?? [], [...at, 'options']);
    }
}

export function isSubcommand(option: CommandOption): option is ExcludeStrict<CommandOption, ValueOption> {
    const { Subcommand, SubcommandGroup } = ApplicationCommandOptionType;
    return option.type === Subcommand || option.type === SubcommandGroup;
}
