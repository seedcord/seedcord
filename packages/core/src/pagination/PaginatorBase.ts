import { pageCursor } from '#pagination/cursor';
import { renderPage } from '#pagination/render';
import { readerFor } from '#src/handlers/InteractionReader';

import type { PageCursor } from '#pagination/cursor';
import type { ItemRender, PageRender } from '#pagination/render';
import type { PageSourceBase } from '#pagination/sources';
import type { HandlerLens, SharedLens } from '#src/handlers/HandlerLens';
import type { ButtonHandler } from '#src/handlers/interaction/components/ButtonHandler';
import type { RepliableHandler } from '#src/handlers/RepliableHandler';
import type { MiddlewareKind } from '#src/metadataKeys';
import type { ReplyResponse } from '@seedcord/types';
import type { AbstractConstructor, Constructor } from 'type-fest';

/**
 * What you pass to `new Paginator(...)`. The fields are the same on both transports. Only the context
 * that the source's loader receives differs.
 *
 * @typeParam Item - The item type, inferred from the source.
 * @typeParam Prefix - The route prefix, inferred from `prefix`.
 * @typeParam Ctx - The transport's page context.
 */
export interface PaginatorConfig<Item, Prefix extends string, Ctx> {
    /** The route prefix used to build the page cursor on the nav buttons. */
    prefix: Prefix;
    source: PageSourceBase<Item, Ctx>;
    /** Render one item, `index` is its absolute position across pages. Ignored when `render` is set. */
    renderItem?: ItemRender<Item>;
    /** Take over the whole page tree. Receives the page data and the controls factory. */
    render?: PageRender<Item>;
    /**
     * Whether the first page is ephemeral. Set `false` to post a public message, where anyone who can see it can
     * click the nav buttons and change the page for everyone.
     *
     * @defaultValue `bot.interactions.ephemeral`
     */
    ephemeral?: boolean;
}

type AnyRepliable<Lens extends HandlerLens> = RepliableHandler<Lens, Lens['interactions'][MiddlewareKind]>;

type NavArgs<Prefix extends string, Lens extends HandlerLens> = ConstructorParameters<
    typeof ButtonHandler<[PageCursor<Prefix>], Lens>
>;

type NavBase<Prefix extends string, Lens extends HandlerLens> = AbstractConstructor<
    ButtonHandler<[PageCursor<Prefix>], Lens>,
    NavArgs<Prefix, Lens>
>;

// `& { execute }` makes execute concrete. an empty `extends Bans.Handler {}` hits TS2515 without it.
type NavHandlerCtor<Prefix extends string, Lens extends HandlerLens> = Constructor<
    ButtonHandler<[PageCursor<Prefix>], Lens> & { execute(): Promise<void> },
    NavArgs<Prefix, Lens>
>;

/**
 * A restart-proof paginator. Clicks are idempotent and still work after a restart because each nav
 * button's customId encodes its full target page. A persistent `@ButtonRoute` on `Handler` dispatches the clicks.
 * Each transport's `Paginator` binds this to its own types.
 *
 * @typeParam Item - The item type, inferred from the source.
 * @typeParam Prefix - The route prefix, inferred from `config.prefix`.
 * @typeParam Lens - The transport types the paginator reads through.
 */
export abstract class PaginatorBase<Item, Prefix extends string, Lens extends HandlerLens = SharedLens> {
    /** The page cursor, pass it to your `@ButtonRoute`. */
    public readonly cursor: PageCursor<Prefix>;

    /** The nav handler base. Extend it with an empty body and decorate it, `@ButtonRoute(p.cursor)`. */
    public readonly Handler: NavHandlerCtor<Prefix, Lens>;

    protected readonly config: PaginatorConfig<Item, Prefix, Lens['pageContext']>;

    /**
     * @param navBase - The transport's own `ButtonHandler`. `Handler` extends it to load only on that transport.
     */
    protected constructor(config: PaginatorConfig<Item, Prefix, Lens['pageContext']>, navBase: NavBase<Prefix, Lens>) {
        this.cursor = pageCursor(config.prefix);
        this.config = config;

        // an arrow captures the paginator lexically so Nav.execute can reach it without aliasing `this`
        const pageFor = (handler: AnyRepliable<Lens>, n: number): Promise<ReplyResponse> => this.page(handler, n);
        this.Handler = class Nav extends navBase {
            async execute(): Promise<void> {
                await this.deferUpdate();
                await this.update(await pageFor(this, this.params.page));
            }
        };
    }

    /**
     * Render a page as a {@link ReplyResponse} without sending anything.
     *
     * @param handler - The handler rendering the page, normally `this`.
     * @param n - The zero-based page.
     */
    public async page(handler: AnyRepliable<Lens>, n: number): Promise<ReplyResponse> {
        const ctx = readerFor<Lens>(handler.core).pageContext(handler.getEvent(), handler.core);
        const view = await this.config.source.page(ctx, n);
        return renderPage(view, this.cursor, this.config);
    }

    /**
     * Send a page through the handler's sender. The sender picks reply, edit, or followUp from its ack state.
     *
     * @param handler - The handler starting the paginator, normally `this`.
     * @param n - The zero-based page to open on.
     */
    public async start(handler: AnyRepliable<Lens>, n = 0): Promise<Lens['message']> {
        const response = await this.page(handler, n);
        return handler.sender.send(response, { ephemeral: this.config.ephemeral });
    }
}
