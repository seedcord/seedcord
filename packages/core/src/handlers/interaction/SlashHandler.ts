import { SlashRouteBrand } from '#decorators/brands';
import { readerFor } from '#src/handlers/InteractionReader';
import { runCase } from '#src/handlers/runCase';

import { InteractionHandler } from './InteractionHandler';

import type { SlashOptions } from '#inputs/SlashOptions';
import type { CacheFor, SlashRegistry } from '#registries/SlashRegistry';
import type { HandlerLens, SharedLens, WithCache } from '#src/handlers/HandlerLens';
import type { CaseReturn, MatchResult, OnlyCases } from '#src/handlers/runCase';
import type { InteractionKind } from '#src/metadataKeys';

// each case gets its own command's cache when a gateway class keeps the default Cache generic.
// if the class passes its own Cache, every case gets that one.
type CaseLens<Route extends keyof SlashRegistry, Lens extends HandlerLens, Key extends Route> = [
    Lens['cache']
] extends [CacheFor<Route>]
    ? WithCache<Lens, CacheFor<Key>>
    : Lens;

type SlashMatchCases<Route extends keyof SlashRegistry, Lens extends HandlerLens, Ret> = {
    [Key in Route]: (options: SlashOptions<Key, CaseLens<Route, Lens, Key>['options']>) => CaseReturn<Ret>;
};

/**
 * Extend this in a plugin whose slash command handler runs on both transports. A bot extends its own
 * transport's `SlashHandler`.
 *
 * Pass the route as the generic, the same string as `@SlashRoute`, then read `this.options` for a single
 * command or `this.match` for several. `this.options` and `this.user` read through {@link SharedLens}.
 * That lens keeps only the fields both transports have. A user option, for example, gives `id`,
 * `username`, `avatar`, and `bot`.
 *
 * @typeParam Route - One or more route keys from {@link SlashRegistry}, e.g. `'ban'` or `'ban' | 'kick'`.
 * @typeParam Lens - The transport types this handler reads through. Each transport's class sets its own.
 * A plugin gets {@link SharedLens} by default. That default lets one class run on both transports.
 */
export abstract class SlashHandler<
    Route extends keyof SlashRegistry,
    Lens extends HandlerLens = SharedLens
> extends InteractionHandler<Lens['interactions'][InteractionKind.Slash], Lens> {
    // @SlashRoute checks its routes against this
    /** @internal */
    declare readonly [SlashRouteBrand]?: Route;

    /** The command's path, such as `search/docs` for the `docs` subcommand of `/search`. */
    declare protected readonly route: Route;

    #options?: object;

    /**
     * The typed options for this command's route. Only the getters for kinds this command declares appear.
     * Each getter's name argument is restricted to that command's options of its kind.
     *
     * - A required option's getter never returns `null`.
     *
     * - Choices narrow to their literal union.
     *
     * - A channel option declared with `addChannelTypes` narrows to those types.
     *
     * On gateway, `this.event.options` has the rest of the discord.js resolver, such as `getSubcommand()`.
     */
    protected get options(): SlashOptions<Route, Lens['options']> {
        this.#options ??= readerFor<Lens>(this.core).options(this.event);
        // justified: the transport's reader has every getter. SlashOptions is its registry-typed view.
        return this.#options as SlashOptions<Route, Lens['options']>;
    }

    /**
     * Run the case for the command that Discord sent. Use this when the handler is registered for several
     * routes.
     *
     * Provide one case per registered route, keyed by its route string. Each case receives the options
     * typed for its own route. The cases must cover every route in the generic. A missing route or an
     * unknown key is a compile error.
     *
     * @param cases - One handler per registered route, keyed by route string.
     * @typeParam Ret - The type that every case must return. Leave it out to get the union of what the cases return.
     * @returns The result of the case that ran.
     *
     * @example
     * ```ts
     * \@SlashRoute('ban', 'kick')
     * class ModHandler extends SlashHandler<'ban' | 'kick'> {
     *     async execute() {
     *         await this.match({
     *             ban: (options) => this.reply(`banning ${options.getUser('target').username}`),
     *             kick: (options) => this.reply(`kicking ${options.getUser('member').username}`)
     *         });
     *     }
     * }
     * ```
     */
    protected async match<
        Ret = never,
        Cases extends SlashMatchCases<Route, Lens, Ret> = SlashMatchCases<Route, Lens, Ret>
    >(cases: OnlyCases<Cases, SlashMatchCases<Route, Lens, Ret>>): Promise<MatchResult<Ret, Cases>> {
        return await runCase<MatchResult<Ret, Cases>>(this, cases, 'command route', this.route, this.options);
    }
}
