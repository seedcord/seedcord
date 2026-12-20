import { decodeComponentRoute } from '#customId/routing';
import { ComponentDefsBrand } from '#decorators/brands';
import { InteractionHandler } from '#src/handlers/interaction/InteractionHandler';
import { readerFor } from '#src/handlers/InteractionReader';
import { runCase } from '#src/handlers/runCase';

import type { DecodedComponentRoute, HasComponentDefs, MatchCases, SingleParams } from '#customId/routing';
import type { HandlerLens } from '#src/handlers/HandlerLens';
import type { MatchResult, OnlyCases } from '#src/handlers/runCase';
import type { ComponentKind } from '#src/metadataKeys';
import type { AnyCustomId } from '@seedcord/custom-id';
import type { ReplyResponse } from '@seedcord/types';

/**
 * Decodes the custom ID and runs `match` for the button, modal, menu action item, and select menu handlers.
 * Extend {@link ButtonHandler}, {@link ModalHandler}, {@link MenuActionItemHandler}, or one of the select menu
 * handlers instead of this class.
 *
 * @typeParam Event - The component interaction type this handler processes
 * @typeParam Defs - The custom ID definitions this handler is registered for
 * @typeParam Lens - The transport types this handler reads through. Each transport's class sets its own.
 */
export abstract class ComponentHandler<
    Event extends Lens['interactions'][ComponentKind],
    Defs extends readonly AnyCustomId[],
    Lens extends HandlerLens
>
    extends InteractionHandler<Event, Lens>
    implements HasComponentDefs<Defs>
{
    // the route decorator checks its custom ID definitions against this
    /** @internal */
    declare readonly [ComponentDefsBrand]?: Defs;

    /**
     * Rewrite the message that holds this component, in place of a new reply. Call it as the first
     * response or after {@link deferUpdate}.
     *
     * @throws A **SeedcordError** with `ReplyIllegalAckState` after `reply` or `defer`. Use `edit` or `followUp` there.
     */
    protected update(response: ReplyResponse<Lens['native']> | string): Promise<Lens['message']> {
        return this.sender.update(response);
    }

    /**
     * Acknowledge the interaction without changing the message that holds this component. Call
     * {@link update} afterwards to rewrite that message.
     *
     * @throws A **SeedcordError** with `ReplyIllegalAckState` once the interaction was acknowledged.
     */
    protected deferUpdate(): Promise<void> {
        return this.sender.deferUpdate();
    }

    #decoded?: DecodedComponentRoute;

    private get decodedRoute(): DecodedComponentRoute {
        this.#decoded ??= decodeComponentRoute(this.constructor, readerFor<Lens>(this.core).customId(this.event));
        return this.#decoded;
    }

    /** The prefix of the custom ID that matched, such as `approve`, without its encoded params. */
    declare protected readonly route: Defs[number]['prefix'];

    /**
     * The decoded params of the single custom ID this handler is registered for.
     *
     * The first read decodes the custom ID. Later reads return the cached result. On a handler
     * registered for several custom IDs this is `never`. Use {@link match} instead.
     *
     * @throws A **StaleCustomId** when the custom ID was encoded under an older shape. The dispatcher turns it into a reply.
     * @throws An **InvalidCustomId** when the custom ID is corrupt. The dispatcher turns it into a reply.
     */
    protected get params(): SingleParams<Defs> {
        // justified: with one definition in Defs, the route decodes to that definition's params
        return this.decodedRoute.params as SingleParams<Defs>;
    }

    /**
     * Run the case for the custom ID that the component was built from. Use this when the handler is
     * registered for several. On such a handler `this.params` is `never`, so match is the only way to read
     * the decoded params.
     *
     * Provide one case per registered custom ID, keyed by its prefix. Each case receives the params decoded
     * for its own custom ID. The compiler checks that the cases cover every registered prefix.
     *
     * @param cases - One handler per registered custom ID, keyed by its prefix.
     * @typeParam Ret - The type that every case must return. Leave it out to get the union of what the cases return.
     * @returns The result of the case that ran.
     * @throws A **SeedcordTypeError** with `MatchCaseMissing` when the custom ID's prefix doesn't have a case.
     * @throws A **StaleCustomId** when the custom ID was encoded under an older shape.
     * @throws An **InvalidCustomId** when the custom ID is corrupt.
     *
     * @example
     * ```ts
     * \@ButtonRoute(Approve, Reject)
     * class ReviewButtons extends ButtonHandler<[typeof Approve, typeof Reject]> {
     *     async execute() {
     *         await this.match({
     *             approve: ({ userId }) => this.reply(`approved <@${userId}>`),
     *             reject: ({ userId }) => this.reply(`rejected <@${userId}>`)
     *         });
     *     }
     * }
     * ```
     */
    protected async match<Ret = never, Cases extends MatchCases<Defs, Ret> = MatchCases<Defs, Ret>>(
        cases: OnlyCases<Cases, MatchCases<Defs, Ret>>
    ): Promise<MatchResult<Ret, Cases>> {
        const { prefix, params } = this.decodedRoute;
        return await runCase<MatchResult<Ret, Cases>>(this, cases, 'component route', prefix, params);
    }
}
