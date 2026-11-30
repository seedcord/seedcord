import { AutocompleteRouteBrand, LensBrand } from '#decorators/brands';
import { apiFor } from '#src/handlers/api';
import { BaseHandler } from '#src/handlers/BaseHandler';
import { readerFor } from '#src/handlers/InteractionReader';
import { runCase } from '#src/handlers/runCase';

import type {
    AutocompletableNames,
    AutocompleteOptions,
    ChoiceValueOf,
    EntryFor,
    FocusedField
} from '#inputs/AutocompleteOptions';
import type { SlashRegistry } from '#registries/SlashRegistry';
import type { AutocompleteResponder } from '#reply/AutocompleteResponder';
import type { DispatchContext } from '#src/dispatch/DispatchContext';
import type { HandlerLens, SharedLens } from '#src/handlers/HandlerLens';
import type { CaseReturn, MatchResult, OnlyCases } from '#src/handlers/runCase';
import type { InteractionKind } from '#src/metadataKeys';
import type { API } from '@discordjs/core/http-only';
import type { Merge } from 'type-fest';

type ChoiceOf<Lens extends HandlerLens, Value> = Merge<Lens['choice'], { value: Value }>;

type FocusedCases<Route extends keyof SlashRegistry, Lens extends HandlerLens, Ret> = {
    [Name in AutocompletableNames<Route>]: (
        value: string,
        respond: (choices: readonly ChoiceOf<Lens, ChoiceValueOf<EntryFor<Route, Name>>>[]) => Promise<void>
    ) => CaseReturn<Ret>;
};

/**
 * Extend this in a plugin whose autocomplete handler runs on both transports. A bot extends its own
 * transport's `AutocompleteHandler`.
 *
 * Pass the command route(s) as the generic, the same string(s) as `@AutocompleteRoute`. `this.user` and
 * `this.options` read through {@link SharedLens}. That lens keeps only the fields both transports have.
 *
 * @typeParam Route - One or more route keys from {@link SlashRegistry}, e.g. `'search'` or `'search' | 'find'`.
 * @typeParam Lens - The transport types this handler reads through. Each transport's class sets its own.
 * A plugin gets {@link SharedLens} by default. That default lets one class run on both transports.
 */
export abstract class AutocompleteHandler<
    Route extends keyof SlashRegistry,
    Lens extends HandlerLens = SharedLens
> extends BaseHandler<Lens['interactions'][InteractionKind.Autocomplete], Lens['core']> {
    // @AutocompleteRoute checks its routes against this
    /** @internal */
    declare readonly [AutocompleteRouteBrand]?: Route;
    // @Gated rejects every gate here, and labels the gate's context by this lens
    /** @internal */
    declare readonly [LensBrand]?: Lens;

    // public because each transport's dispatcher constructs it. with BaseHandler's protected ctor
    // inherited, the transport's HandlerConstructor type turns into never.
    constructor(
        event: Lens['interactions'][InteractionKind.Autocomplete],
        core: Lens['core'],
        dispatch: DispatchContext,
        responder: AutocompleteResponder<Lens['choice']>
    ) {
        super(event, core, dispatch, 'interactions');
        this.#responder = responder;
    }

    readonly #responder: AutocompleteResponder<Lens['choice']>;

    /** The command's path, such as `search/docs` for the `docs` subcommand of `/search`. */
    declare protected readonly route: Route;

    /** Typed Discord REST API (`@discordjs/core/http-only`) over `core.rest`, one instance per core. */
    protected get api(): API {
        return apiFor(this.core.rest);
    }

    /** The user typing into the focused option. It's never null, in a guild or in a DM. */
    protected get user(): Lens['user'] {
        return readerFor<Lens>(this.core).user(this.event);
    }

    #focused?: { name: string; value: string };

    /**
     * The focused option for this interaction. `value` is always the raw partial string the user is typing,
     * even for an integer or number option. Coerce it yourself when you need a number.
     */
    protected get focused(): FocusedField<Route> {
        this.#focused ??= readerFor<Lens>(this.core).focused(this.event);
        // the registry constrains the names
        return this.#focused as FocusedField<Route>;
    }

    #options?: object;

    /**
     * The options the user already filled in on this command. Discord sends only string, integer, number,
     * and boolean options during autocomplete. Every getter can return `null` because the user may not have
     * filled that option in yet. The focused field is on `this.focused`.
     */
    protected get options(): AutocompleteOptions<Route> {
        this.#options ??= readerFor<Lens>(this.core).options(this.event);
        // the reader's object has every getter. the cast narrows their names and results to this route's options.
        return this.#options as AutocompleteOptions<Route>;
    }

    /**
     * Run the case for the focused field. Because an autocomplete always dispatches by which field is
     * focused, match is how you read it.
     *
     * Provide one case per autocompletable field across the registered commands, keyed by field name. Each
     * case receives the focused partial value and a `respond` typed to that field's choice value. The
     * cases must cover every autocompletable field. A missing field or an unknown key is a compile error.
     *
     * @param cases - One handler per autocompletable field, keyed by field name.
     * @typeParam Ret - The type that every case must return. Leave it out to get the union of what the cases return.
     * @returns The result of the case that ran.
     * @throws A **SeedcordTypeError** with `MatchCaseMissing` when the focused field doesn't have a case. Only a stale-deployed command can send one.
     *
     * @example
     * ```ts
     * \@AutocompleteRoute('search')
     * class SearchAutocomplete extends AutocompleteHandler<'search'> {
     *     async execute() {
     *         await this.match({
     *             query: (value, respond) => respond(titles(value).map((s) => ({ name: s, value: s }))),
     *             tag: (value, respond) => respond(tags(value).map((s) => ({ name: s, value: s })))
     *         });
     *     }
     * }
     * ```
     */
    protected async match<Ret = never, Cases extends FocusedCases<Route, Lens, Ret> = FocusedCases<Route, Lens, Ret>>(
        cases: OnlyCases<Cases, FocusedCases<Route, Lens, Ret>>
    ): Promise<MatchResult<Ret, Cases>> {
        const { name, value } = this.focused;
        const respond = (choices: readonly Lens['choice'][]): Promise<void> => this.respond(choices);
        return await runCase<MatchResult<Ret, Cases>>(this, cases, 'focused field', name, value, respond);
    }

    /**
     * Send the suggestions that Discord lists under the focused option. Prefer {@link match}. It types
     * each field's choice values to that option's type.
     */
    protected respond(choices: readonly Lens['choice'][]): Promise<void> {
        return this.#responder.respond(choices);
    }
}
