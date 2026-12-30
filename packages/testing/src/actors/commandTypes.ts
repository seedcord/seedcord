import type { TestChannel } from './TestChannel';
import type { TestRole } from './TestRole';
import type { TestUser } from './TestUser';
import type { MessageContextMenuRegistry, SlashRegistry, UserContextMenuRegistry } from '@seedcord/core';
import type { OptionKind, SlashOption } from '@seedcord/core/internal';
import type { ConditionalKeys, Simplify } from 'type-fest';

type AnyCommand = keyof (SlashRegistry & UserContextMenuRegistry & MessageContextMenuRegistry);
// the registries are empty until codegen runs. any name has to type-check until then
type NameIn<Registry> = [AnyCommand] extends [never] ? string : keyof Registry & string;

/** A slash command's route, like `'ban'` or `'settings/roles/add'`. */
export type SlashRouteName = NameIn<SlashRegistry>;
/** The name of a command in a user's right-click menu. */
export type UserMenuName = NameIn<UserContextMenuRegistry>;
/** The name of a command in a message's right-click menu. */
export type MessageMenuName = NameIn<MessageContextMenuRegistry>;

interface ValueByKind extends Record<OptionKind, unknown> {
    string: string;
    integer: number;
    number: number;
    boolean: boolean;
    user: TestUser;
    channel: TestChannel;
    role: TestRole;
    mentionable: TestUser | TestRole;
    attachment: File;
}

/** Any value that a slash command option can take. */
export type SlashOptionValue = ValueByKind[OptionKind];

type ValueOf<Option> = Option extends { choices: readonly (infer Choice)[] }
    ? Choice
    : Option extends { kind: infer Kind extends OptionKind }
      ? ValueByKind[Kind]
      : never;

type OptionsIn<Route> = Route extends keyof SlashRegistry
    ? SlashRegistry[Route] extends { options: infer Options }
        ? Options
        : never
    : Record<string, SlashOption>;

type RequiredNames<Options> = ConditionalKeys<Options, { required: true }>;

type Values<Options> = Simplify<
    { [Name in RequiredNames<Options>]: ValueOf<Options[Name]> } & {
        [Name in keyof Options as Options[Name] extends { required: true } ? never : Name]?: ValueOf<Options[Name]>;
    }
>;

/** The options argument of `slash()`. It's optional when the command doesn't have a required option. */
export type SlashArguments<Route> = [Route] extends [keyof SlashRegistry]
    ? [keyof OptionsIn<Route>] extends [never]
        ? []
        : [RequiredNames<OptionsIn<Route>>] extends [never]
          ? [options?: Values<OptionsIn<Route>>]
          : [options: Values<OptionsIn<Route>>]
    : [options?: Record<string, SlashOptionValue>];

/** The names of a command's options that suggest values while someone types. */
export type AutocompleteOption<Route> = Route extends keyof SlashRegistry
    ? ConditionalKeys<OptionsIn<Route>, { autocomplete: true }> & string
    : string;

/** The options that someone has already filled in when an autocomplete runs. */
export type PartialSlashOptions<Route> = Route extends keyof SlashRegistry
    ? Partial<Values<OptionsIn<Route>>>
    : Record<string, SlashOptionValue>;
