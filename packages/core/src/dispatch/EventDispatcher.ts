import { paint } from '@seedcord/errors';
import { Logger } from '@seedcord/logger';
import { asError } from '@seedcord/utils/internal';

import { eventMiddlewareMetaOf } from '#decorators/registerEventMiddleware';
import { isHandlerFor } from '#src/handlers/isHandlerFor';
import { EventMetadataKey } from '#src/metadataKeys';

import { EventRun } from './EventRun';
import { HandlerLoader } from './HandlerLoader';
import { MiddlewareRegistry } from './MiddlewareRegistry';
import { OnceTracker } from './OnceTracker';

import type { RegisterEventMetadataEntry } from '#decorators/registerEvent';
import type { GateContextBase } from '#gates/Gate';
import type { BaseHandler } from '#src/handlers/BaseHandler';
import type { EventMiddleware } from '#src/handlers/event/EventMiddleware';
import type { EventName, HandlerLens } from '#src/handlers/HandlerLens';
import type { InFlight } from '#src/lifecycle/InFlight';
import type { Transport } from '#src/plugin/options';
import type { Initializeable } from '#src/plugin/Plugin';
import type { DispatchContext } from './DispatchContext';
import type { DispatchOrigin } from './DispatchOrigin';
import type { EventDispatchResult } from './dispatchResult';
import type { RegisteredEventHandlerEntry } from './EventRun';
import type { MiddlewareRegistrationOf } from './MiddlewareRegistry';
import type { EventFrequency, HmrAware, HmrUpdateEvent, TypedConstructor } from '@seedcord/types';
import type { Constructor } from 'type-fest';

/** @internal */
export type EventHandlerCtor<Lens extends HandlerLens> = Constructor<
    BaseHandler<Lens['events'][EventName<Lens>], Lens['core']>,
    never[]
>;

/** @internal */
export type EventMiddlewareCtor<Lens extends HandlerLens> = TypedConstructor<
    typeof EventMiddleware<EventName<Lens>, Lens>
>;

interface EventFault {
    readonly handlerName: string;
    readonly args: unknown;
    readonly dispatch: DispatchContext;
}

/**
 * Each transport fills this in because each one gets a different payload for the same event. Core doesn't depend on discord.js.
 *
 * @internal
 */
export interface EventTransport<Lens extends HandlerLens> {
    readonly core: Lens['core'];
    readonly kind: Transport;
    readonly folder: { readonly path: string | null; readonly middlewares?: string | undefined } | undefined;
    listen<Name extends EventName<Lens>>(name: Name, listener: (args: Lens['events'][Name]) => void): void;
    origin(args: Lens['events'][EventName<Lens>]): DispatchOrigin;
    gateContext<Name extends EventName<Lens>>(
        name: Name,
        args: Lens['events'][Name],
        dispatch: DispatchContext
    ): GateContextBase;
    reportFault(caught: unknown, fault: EventFault): void;
    dispatching<Name extends EventName<Lens>>(dispatchId: string, name: Name, args: Lens['events'][Name]): void;
    dispatched(dispatchId: string, name: EventName<Lens>, result: EventDispatchResult, durationMs: number): void;
    unhandled(error: Error, name: EventName<Lens>): void;
}

/**
 * Loads the event handlers and their middleware, then runs them on each event the transport sends.
 * Interactions route through each transport's InteractionDispatcher.
 *
 * @internal
 */
export class EventDispatcher<Lens extends HandlerLens> implements Initializeable, HmrAware {
    private readonly logger = new Logger('Events', { channel: 'events' });
    private isInitialized = false;

    private readonly eventMap = new Map<EventName<Lens>, RegisteredEventHandlerEntry<Lens>[]>();
    private readonly middlewares: MiddlewareRegistry<EventMiddlewareCtor<Lens>, EventName<Lens>>;
    private readonly onceRuns = new OnceTracker();
    private readonly attachedEvents = new Set<EventName<Lens>>();

    private readonly loader: HandlerLoader<EventHandlerCtor<Lens>, EventMiddlewareCtor<Lens>, EventName<Lens>>;

    public constructor(
        private readonly transport: EventTransport<Lens>,
        private readonly inFlight: Pick<InFlight, 'admit'>
    ) {
        const registration: MiddlewareRegistrationOf<EventMiddlewareCtor<Lens>, EventName<Lens>> = (ctor) => {
            const metadata = eventMiddlewareMetaOf<EventName<Lens>>(ctor);
            if (!metadata) return undefined;
            return { priority: metadata.priority, ...(metadata.events && { keys: metadata.events }) };
        };
        this.middlewares = new MiddlewareRegistry(registration);
        this.loader = new HandlerLoader({
            handlersDir: transport.folder?.path ?? null,
            middlewaresDir: transport.folder?.middlewares,
            middlewares: this.middlewares,
            host: transport.core,
            logger: this.logger,
            isHandler: (value): value is EventHandlerCtor<Lens> => isHandlerFor(value, transport.kind, 'event'),
            isMiddleware: (value): value is EventMiddlewareCtor<Lens> =>
                isHandlerFor(value, transport.kind, 'eventMiddleware'),
            storeHandler: (ctor) => this.storeHandler(ctor),
            removeHandler: (ctor) => this.unregisterHandler(ctor)
        });
    }

    public async init(): Promise<void> {
        if (this.isInitialized) {
            return;
        }
        this.isInitialized = true;

        await this.loader.load();
        this.attachAll();
        this.reportLoad();
    }

    private reportLoad(): void {
        const { utils } = this.logger;
        const { loadedHandlers, loadedMiddlewares } = this.loader;

        utils.summary(
            'Loaded',
            { 'event handlers': loadedHandlers.length, middlewares: loadedMiddlewares.length },
            'debug'
        );

        if (loadedMiddlewares.length > 0) {
            utils.block('Loaded event middlewares', utils.entries(loadedMiddlewares), 'debug');
        }

        const perEvent: Record<string, number> = {};
        for (const [event, handlers] of this.eventMap) perEvent[event] = handlers.length;

        utils.block('Loaded event handlers', [...utils.entries(loadedHandlers), ...utils.counts(perEvent)], 'debug');
    }

    /** @internal */
    public async onHmr(event: HmrUpdateEvent): Promise<void> {
        await this.loader.onHmr(event);
    }

    private unregisterHandler(handlerClass: EventHandlerCtor<Lens>): void {
        for (const [event, handlers] of this.eventMap) {
            const index = handlers.findIndex((h) => h.ctor === handlerClass);
            if (index === -1) continue;

            handlers.splice(index, 1);
            if (handlers.length === 0) {
                this.eventMap.delete(event);
            }
        }
    }

    private storeHandler(handlerClass: EventHandlerCtor<Lens>): true {
        // justified: @RegisterEvent is the only writer of this key
        const entries = Reflect.getMetadata(EventMetadataKey, handlerClass) as RegisterEventMetadataEntry<
            EventName<Lens>
        >[];

        const register = (key: EventName<Lens>, frequency: EventFrequency): void => {
            let handlers = this.eventMap.get(key);
            if (!handlers) {
                handlers = [];
                this.eventMap.set(key, handlers);
            }

            handlers.push({
                ctor: handlerClass,
                frequency
            });

            // seedcord dev can reload a file after init(). Its handler may listen for an event that doesn't have a listener yet
            if (this.isInitialized && !this.attachedEvents.has(key)) {
                this.attachListener(key);
            }
        };

        for (const entry of entries) register(entry.event, entry.frequency);
        return true;
    }

    private attachAll(): void {
        for (const [eventName] of this.eventMap) {
            this.attachListener(eventName);
        }
    }

    private attachListener<Name extends EventName<Lens>>(eventName: Name): void {
        if (this.attachedEvents.has(eventName)) return;
        this.attachedEvents.add(eventName);

        const handlerEntries = this.eventMap.get(eventName);
        this.logger.debug(
            `Attaching ${paint.sky.bold(eventName)} with ${paint.mute(handlerEntries?.length ?? 0)} handler(s)`
        );

        this.transport.listen(eventName, (args) => {
            void this.inFlight.admit(() =>
                this.processEvent(eventName, args).catch((caught: unknown) => this.reportUnhandled(caught, eventName))
            );
        });
    }

    private reportUnhandled(caught: unknown, name: EventName<Lens>): void {
        const error = asError(caught);
        this.logger.error(`[${paint.coral.bold('UNHANDLED ERROR AT ROOT')}] ${error.name}`, error.stack);
        this.transport.unhandled(error, name);
    }

    private async processEvent<Name extends EventName<Lens>>(
        eventName: Name,
        args: Lens['events'][Name]
    ): Promise<void> {
        const entries = this.eventMap.get(eventName)?.filter((entry) => !this.onceRuns.isSpent(entry, eventName));
        if (!entries?.length) return;

        await new EventRun({
            transport: this.transport,
            logger: this.logger,
            name: eventName,
            args,
            entries,
            middlewares: this.middlewares.chainFor(eventName),
            onceRuns: this.onceRuns
        }).run();
    }
}
