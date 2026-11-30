import { readerFor } from '#src/handlers/InteractionReader';
import { runCase } from '#src/handlers/runCase';

import { InteractionHandler } from './InteractionHandler';

import type { ContextMenuKindBrand, ContextMenuNamesBrand } from '#decorators/brands';
import type { ContextMenuKind, MenuCacheFor, NamesFor } from '#registries/ContextMenuRegistry';
import type { HandlerLens, SharedLens, WithCache } from '#src/handlers/HandlerLens';
import type { CaseReturn, MatchResult, OnlyCases } from '#src/handlers/runCase';
import type { InteractionKind } from '#src/metadataKeys';
import type { ApplicationCommandType } from 'discord-api-types/v10';

type Targets<Lens extends HandlerLens, Kind extends ContextMenuKind, Name extends NamesFor<Kind>> = WithCache<
    Lens,
    MenuCacheFor<Kind, Name>
>['targets'];

type UserMenuCases<Names extends NamesFor<ApplicationCommandType.User>, Lens extends HandlerLens, Ret> = {
    [Name in Names]: (
        target: Targets<Lens, ApplicationCommandType.User, Name>['user'],
        member: Targets<Lens, ApplicationCommandType.User, Name>['member']
    ) => CaseReturn<Ret>;
};

type MessageMenuCases<Names extends NamesFor<ApplicationCommandType.Message>, Lens extends HandlerLens, Ret> = {
    [Name in Names]: (target: Targets<Lens, ApplicationCommandType.Message, Name>['message']) => CaseReturn<Ret>;
};

/**
 * Extend this in a plugin whose user context menu handler runs on both transports. A bot extends its own
 * transport's `UserContextMenuHandler`.
 *
 * `this.target` and `this.targetMember` read through {@link SharedLens}. That lens keeps only the fields
 * both transports have.
 *
 * @typeParam Names - One or more user context menu command names from the generated registry.
 * @typeParam Lens - The transport types this handler reads through. Each transport's class sets its own.
 * A plugin gets {@link SharedLens} by default. That default lets one class run on both transports.
 */
export abstract class UserContextMenuHandler<
    Names extends NamesFor<ApplicationCommandType.User>,
    Lens extends HandlerLens = SharedLens
> extends InteractionHandler<Lens['interactions'][InteractionKind.UserContextMenu], Lens> {
    // @UserContextMenuRoute checks its kind and names against these
    /** @internal */
    declare readonly [ContextMenuKindBrand]?: ApplicationCommandType.User;
    /** @internal */
    declare readonly [ContextMenuNamesBrand]?: Names;

    /** The user that someone right-clicked to run the command. */
    protected get target(): Lens['targets']['user'] {
        return readerFor<Lens>(this.core).userTarget(this.event);
    }

    /** That user's guild member, or `null` outside a guild. */
    protected get targetMember(): Lens['targets']['member'] {
        return readerFor<Lens>(this.core).memberTarget(this.event);
    }

    /** The command's name in the right-click menu, such as `View Profile`. */
    declare protected readonly route: Names;

    /**
     * Run the case for the command that Discord sent. Use this when the handler is registered for several
     * names.
     *
     * Provide one case per registered name, keyed by the name Discord shows in the right-click menu. Each
     * case receives the clicked user and that user's guild member. The cases must cover every name in the
     * generic. A missing name or an unknown key is a compile error.
     *
     * @param cases - One handler per registered command name.
     * @typeParam Ret - The type that every case must return. Leave it out to get the union of what the cases return.
     * @returns The result of the case that ran.
     *
     * @example
     * ```ts
     * \@UserContextMenuRoute('View Profile', 'Warn')
     * class Moderation extends UserContextMenuHandler<'View Profile' | 'Warn'> {
     *     async execute() {
     *         await this.match({
     *             'View Profile': (user) => this.reply(`Profile for ${user.username}.`),
     *             Warn: (user, member) => this.reply(member ? `Warned ${user.username}.` : 'Run this in a server.')
     *         });
     *     }
     * }
     * ```
     */
    protected async match<Ret = never, Cases extends UserMenuCases<Names, Lens, Ret> = UserMenuCases<Names, Lens, Ret>>(
        cases: OnlyCases<Cases, UserMenuCases<Names, Lens, Ret>>
    ): Promise<MatchResult<Ret, Cases>> {
        return await runCase<MatchResult<Ret, Cases>>(
            this,
            cases,
            'context menu command',
            this.route,
            this.target,
            this.targetMember
        );
    }
}

/**
 * Extend this in a plugin whose message context menu handler runs on both transports. A bot extends its
 * own transport's `MessageContextMenuHandler`.
 *
 * `this.target` reads through {@link SharedLens}. On both transports that lens gives only the message's `id`.
 *
 * @typeParam Names - One or more message context menu command names from the generated registry.
 * @typeParam Lens - The transport types this handler reads through. Each transport's class sets its own.
 * A plugin gets {@link SharedLens} by default. That default lets one class run on both transports.
 */
export abstract class MessageContextMenuHandler<
    Names extends NamesFor<ApplicationCommandType.Message>,
    Lens extends HandlerLens = SharedLens
> extends InteractionHandler<Lens['interactions'][InteractionKind.MessageContextMenu], Lens> {
    // @MessageContextMenuRoute checks its kind and names against these
    /** @internal */
    declare readonly [ContextMenuKindBrand]?: ApplicationCommandType.Message;
    /** @internal */
    declare readonly [ContextMenuNamesBrand]?: Names;

    /** The message that someone right-clicked to run the command. */
    protected get target(): Lens['targets']['message'] {
        return readerFor<Lens>(this.core).messageTarget(this.event);
    }

    /** The command's name in the right-click menu, such as `Report Message`. */
    declare protected readonly route: Names;

    /**
     * Run the case for the command that Discord sent. Use this when the handler is registered for several
     * names.
     *
     * Provide one case per registered name, keyed by the name Discord shows in the right-click menu. Each
     * case receives the clicked message. The cases must cover every name in the generic. A missing name or
     * an unknown key is a compile error.
     *
     * @param cases - One handler per registered command name.
     * @typeParam Ret - The type that every case must return. Leave it out to get the union of what the cases return.
     * @returns The result of the case that ran.
     *
     * @example
     * ```ts
     * \@MessageContextMenuRoute('Report Message', 'Bookmark Message')
     * class MessageTools extends MessageContextMenuHandler<'Report Message' | 'Bookmark Message'> {
     *     async execute() {
     *         await this.match({
     *             'Report Message': (message) => this.report(message.id),
     *             'Bookmark Message': (message) => this.bookmark(message.id)
     *         });
     *     }
     * }
     * ```
     */
    protected async match<
        Ret = never,
        Cases extends MessageMenuCases<Names, Lens, Ret> = MessageMenuCases<Names, Lens, Ret>
    >(cases: OnlyCases<Cases, MessageMenuCases<Names, Lens, Ret>>): Promise<MatchResult<Ret, Cases>> {
        return await runCase<MatchResult<Ret, Cases>>(this, cases, 'context menu command', this.route, this.target);
    }
}
