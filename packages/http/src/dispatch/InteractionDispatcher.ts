import {
    HandlerLoader,
    interactionMiddleware,
    isHandlerFor,
    MiddlewareRegistry,
    RouteRegistry
} from '@seedcord/core/internal';
import { Logger } from '@seedcord/logger';

import type { HandlerConstructor, HandlerSlots, InteractionMiddlewareConstructor } from '#handlers/constructors';
import type { RouteMaps } from '#src/dispatch/resolve';
import type { MiddlewareKind } from '@seedcord/core';
import type { ContextMenuLeaves, ContributionHost, Initializeable } from '@seedcord/core/internal';
import type { HmrAware, HmrUpdateEvent } from '@seedcord/types';

// hmr swaps entries in these maps while resolve() reads them per request
export class InteractionDispatcher implements Initializeable, HmrAware {
    /** @internal */
    public readonly middlewares = new MiddlewareRegistry<InteractionMiddlewareConstructor>(interactionMiddleware);

    /** @internal */
    public readonly logger = new Logger('Interactions', { channel: 'interactions' });

    private readonly routes = new RouteRegistry<HandlerSlots>();

    public get maps(): RouteMaps {
        return this.routes.maps;
    }

    private isInitialized = false;
    private readonly loader: HandlerLoader<HandlerConstructor, InteractionMiddlewareConstructor, MiddlewareKind>;

    constructor(host: ContributionHost, handlersDir: string | null, middlewaresDir?: string) {
        this.loader = new HandlerLoader({
            handlersDir,
            middlewaresDir,
            middlewares: this.middlewares,
            host,
            logger: this.logger,
            isHandler: (value): value is HandlerConstructor => this.isHandler(value),
            isMiddleware: (value): value is InteractionMiddlewareConstructor => this.isMiddleware(value),
            storeHandler: (ctor, from) => this.routes.register(ctor, from),
            removeHandler: (ctor) => this.routes.unregister(ctor)
        });
    }

    /** @internal */
    public async init(): Promise<void> {
        if (this.isInitialized) return;
        this.isInitialized = true;

        await this.loader.load();
        this.reportLoad();
    }

    private reportLoad(): void {
        const { utils } = this.logger;
        const { loadedHandlers, loadedMiddlewares } = this.loader;

        if (loadedMiddlewares.length > 0) {
            utils.block('Loaded middlewares', utils.entries(loadedMiddlewares), 'debug');
        }

        utils.block(
            'Loaded handlers',
            [...utils.entries(loadedHandlers), ...utils.counts({ routes: this.routes.size })],
            'debug'
        );
    }

    /** @internal */
    public async onHmr(event: HmrUpdateEvent): Promise<void> {
        await this.loader.onHmr(event);
    }

    public warnUnhandledRoutes(commandLeaves: Iterable<string>): void {
        this.routes.warnUnhandledRoutes(this.logger, commandLeaves);
    }

    public warnUnhandledContextMenuRoutes(leaves: ContextMenuLeaves): void {
        this.routes.warnUnhandledContextMenuRoutes(this.logger, leaves);
    }

    private isHandler(value: unknown): value is HandlerConstructor {
        return isHandlerFor(value, 'http', 'interaction');
    }

    private isMiddleware(value: unknown): value is InteractionMiddlewareConstructor {
        return isHandlerFor(value, 'http', 'interactionMiddleware');
    }
}
