import { PaginatorBase } from '@seedcord/core/internal';

import { ButtonHandler } from '#handlers/interaction/components/ButtonHandler';

import type { GatewayLens } from '#handlers/GatewayLens';
import type { PaginatorConfig } from '@seedcord/core';
import type { PageCursor } from '@seedcord/core/internal';
import type { CacheType } from 'discord.js';

/**
 * A restart-proof paginator. Clicks are idempotent and still work after a restart because each nav
 * button's customId encodes its full target page. A persistent `@ButtonRoute` on `Handler` dispatches the clicks.
 *
 * @typeParam Item - The item type, inferred from the source.
 * @typeParam Prefix - The route prefix, inferred from `config.prefix`.
 *
 * @example
 * ```ts
 * export const Bans = new Paginator({
 *     prefix: 'bans',
 *     source: new ArraySource((ctx) => ctx.guild?.bans.fetch().then((b) => [...b.values()]) ?? [], { perPage: 10 }),
 *     renderItem: (ban) => ban.user.tag
 * });
 *
 * \@ButtonRoute(Bans.cursor)
 * export class BansNav extends Bans.Handler {}
 * ```
 */
export class Paginator<Item, const Prefix extends string> extends PaginatorBase<Item, Prefix, GatewayLens> {
    public constructor(config: PaginatorConfig<Item, Prefix, GatewayLens['pageContext']>) {
        // CacheType because a click in a DM arrives as an uncached interaction
        super(config, ButtonHandler<[PageCursor<Prefix>], CacheType>);
    }
}
