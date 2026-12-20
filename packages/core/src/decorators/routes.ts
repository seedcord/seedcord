import { ApplicationCommandType } from 'discord-api-types/v10';

import { contextMenuRouteOf, storeInteractionRoute } from '#decorators/interactionRoutes';
import { InteractionKind } from '#src/metadataKeys';

import type { RoutableConstructor } from '#decorators/interactionRoutes';
import type { ContextMenuKind, NamesFor } from '#registries/ContextMenuRegistry';
import type { SlashRegistry } from '#registries/SlashRegistry';
import type { AutocompleteRouteBrand, ContextMenuKindBrand, ContextMenuNamesBrand, SlashRouteBrand } from './brands';
import type { Constructor, LiteralUnion } from 'type-fest';

// every route arrives on a phantom brand because a decorator can't read a class's generic
type SlashRouteOf<TCtor extends RoutableConstructor> =
    InstanceType<TCtor> extends {
        [SlashRouteBrand]?: infer Route extends keyof SlashRegistry;
    }
        ? Route
        : never;

type AutocompleteRouteOf<TCtor extends RoutableConstructor> =
    InstanceType<TCtor> extends {
        [AutocompleteRouteBrand]?: infer Route extends keyof SlashRegistry;
    }
        ? Route
        : never;

type ContextMenuKindOf<TCtor extends RoutableConstructor> =
    InstanceType<TCtor> extends {
        [ContextMenuKindBrand]?: infer Kind extends ContextMenuKind;
    }
        ? Kind
        : never;

type ContextMenuNamesOf<TCtor extends RoutableConstructor> =
    InstanceType<TCtor> extends {
        [ContextMenuNamesBrand]?: infer Names;
    }
        ? Names
        : never;

export type SameSet<Left, Right> = [Left] extends [Right] ? ([Right] extends [Left] ? true : false) : false;

export type Mismatch<Message extends string, Decorator, Generic> = Constructor<
    [Message, { decorator: Decorator; generic: Generic }]
>;

// this checks registry membership because the decorators accept any string
type AssertNames<
    Names extends string,
    Registered,
    Declared,
    Decorator extends string,
    Handler extends string,
    TCtor extends RoutableConstructor
> = [Names] extends [Registered]
    ? SameSet<Names, Declared> extends true
        ? TCtor
        : Mismatch<`${Decorator} does not match the ${Handler} generic`, Names, Declared>
    : Constructor<[`${Decorator} lists an unregistered command`, Exclude<Names, Registered>]>;

type AssertSlashRoute<Route extends string, TCtor extends RoutableConstructor> = AssertNames<
    Route,
    keyof SlashRegistry,
    SlashRouteOf<TCtor>,
    'SlashRoute',
    'SlashHandler',
    TCtor
>;

type AssertAutocompleteRoute<Route extends string, TCtor extends RoutableConstructor> = AssertNames<
    Route,
    keyof SlashRegistry,
    AutocompleteRouteOf<TCtor>,
    'AutocompleteRoute',
    'AutocompleteHandler',
    TCtor
>;

type AssertContextMenuRoute<Kind extends ContextMenuKind, Names extends string, TCtor extends RoutableConstructor> =
    SameSet<Kind, ContextMenuKindOf<TCtor>> extends true
        ? AssertNames<Names, NamesFor<Kind>, ContextMenuNamesOf<TCtor>, 'ContextMenuRoute', 'ContextMenuHandler', TCtor>
        : Mismatch<'ContextMenuRoute does not match the ContextMenuHandler kind', Kind, ContextMenuKindOf<TCtor>>;

/**
 * Routes one or more slash commands to a `SlashHandler`.
 *
 * Pass the same route string(s) as the handler's generic. On a handler for one command, read
 * `this.options`. On a handler for several, branch with `this.match`. The decorator routes and the generic must match exactly. Listing
 * fewer or more than the handler declares is a compile error. Subcommands use a slash path.
 *
 * @param routes - The route string(s) this handler serves, e.g. `'ban'`, `'ban', 'kick'`, or `'demo/setup'`.
 * @decorator
 * @example
 * ```ts
 * \@SlashRoute('ban')
 * class BanHandler extends SlashHandler<'ban'> {
 *     async execute() {
 *         const target = this.options.getUser('target');
 *     }
 * }
 * ```
 */
export function SlashRoute<const Route extends LiteralUnion<keyof SlashRegistry, string>>(...routes: Route[]) {
    return function <TCtor extends RoutableConstructor>(constructor: AssertSlashRoute<Route, TCtor>): void {
        storeInteractionRoute(InteractionKind.Slash, routes, constructor);
    };
}

/**
 * Routes one or more commands' autocomplete to an `AutocompleteHandler`.
 *
 * Pass the same command route string(s) as the handler's generic. One command branches with `this.match`
 * over its autocompletable fields, several commands share one handler whose cases span every command's
 * fields. Listing fewer or more commands than the handler declares is a compile error since the
 * decorator routes and the generic must match exactly.
 *
 * @param routes - The command route string(s) this handler serves, e.g. `'search'` or `'search', 'find'`.
 * @decorator
 * @example
 * ```ts
 * \@AutocompleteRoute('search')
 * class SearchAutocomplete extends AutocompleteHandler<'search'> {
 *     async execute() {
 *         await this.match({ query: (value, respond) => respond([{ name: value, value }]) });
 *     }
 * }
 * ```
 */
export function AutocompleteRoute<const Route extends LiteralUnion<keyof SlashRegistry, string>>(...routes: Route[]) {
    return function <TCtor extends RoutableConstructor>(constructor: AssertAutocompleteRoute<Route, TCtor>): void {
        storeInteractionRoute(InteractionKind.Autocomplete, routes, constructor);
    };
}

/**
 * Routes one or more user context-menu commands to a `UserContextMenuHandler`.
 *
 * Every name is checked against the user registry. The handler's generic must declare the same names,
 * checked in both directions.
 *
 * @param names - The command name(s) this handler serves.
 * @decorator
 * @example
 * ```ts
 * \@UserContextMenuRoute('View Profile')
 * class ViewProfile extends UserContextMenuHandler<'View Profile'> {
 *     async execute() {
 *         const user = this.target;
 *     }
 * }
 * ```
 */
export function UserContextMenuRoute<const Names extends LiteralUnion<NamesFor<ApplicationCommandType.User>, string>>(
    ...names: Names[]
) {
    return function <TCtor extends RoutableConstructor>(
        constructor: AssertContextMenuRoute<ApplicationCommandType.User, Names, TCtor>
    ): void {
        storeInteractionRoute(contextMenuRouteOf(ApplicationCommandType.User), names, constructor);
    };
}

/**
 * Routes one or more message context-menu commands to a `MessageContextMenuHandler`.
 *
 * Every name is checked against the message registry. The handler's generic must declare the same names,
 * checked in both directions.
 *
 * @param names - The command name(s) this handler serves.
 * @decorator
 * @example
 * ```ts
 * \@MessageContextMenuRoute('Report Message')
 * class ReportMessage extends MessageContextMenuHandler<'Report Message'> {
 *     async execute() {
 *         const message = this.target;
 *     }
 * }
 * ```
 */
export function MessageContextMenuRoute<
    const Names extends LiteralUnion<NamesFor<ApplicationCommandType.Message>, string>
>(...names: Names[]) {
    return function <TCtor extends RoutableConstructor>(
        constructor: AssertContextMenuRoute<ApplicationCommandType.Message, Names, TCtor>
    ): void {
        storeInteractionRoute(contextMenuRouteOf(ApplicationCommandType.Message), names, constructor);
    };
}
