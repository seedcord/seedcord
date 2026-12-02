import { PaginatorBase } from '@seedcord/core/internal';

import { ButtonHandler } from '#handlers/interaction/components/ButtonHandler';

import type { HttpLens } from '#handlers/HttpLens';
import type { PaginatorConfig } from '@seedcord/core';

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
 *     source: new ArraySource((ctx) => loadBans(ctx.guildId), { perPage: 10 }),
 *     renderItem: (ban) => ban.user.username
 * });
 *
 * \@ButtonRoute(Bans.cursor)
 * export class BansNav extends Bans.Handler {}
 * ```
 */
export class Paginator<Item, const Prefix extends string> extends PaginatorBase<Item, Prefix, HttpLens> {
    public constructor(config: PaginatorConfig<Item, Prefix, HttpLens['pageContext']>) {
        super(config, ButtonHandler);
    }
}
