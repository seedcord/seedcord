import {
    EventMetadataKey,
    eventMiddlewareMetaOf,
    HandlerLoader,
    isHandlerFor,
    MiddlewareRegistry,
    OnceTracker,
    PublishDefault
} from '@seedcord/core/internal';
import { paint } from '@seedcord/errors';
import { Logger } from '@seedcord/logger';
import { asError } from '@seedcord/utils/internal';

import { EventRun } from './EventRun';

import type { EventHandlerConstructor, EventMiddlewareConstructor } from '#handlers/constructors';
import type { ValidNonInteractionKeys } from '#handlers/interactionTypes';
import type { Core } from '#interfaces/Core';
import type { RegisteredEventHandlerEntry } from './EventRun';
import type { Initializeable, MiddlewareRegistrationOf, RegisterEventMetadataEntry } from '@seedcord/core/internal';
import type { InFlight } from '@seedcord/core/node/internal';
import type { EventFrequency, HmrAware, HmrUpdateEvent } from '@seedcord/types';
import type { ClientEvents } from 'discord.js';

const eventMiddleware: MiddlewareRegistrationOf<EventMiddlewareConstructor, ValidNonInteractionKeys> = (ctor) => {
    const metadata = eventMiddlewareMetaOf<ValidNonInteractionKeys>(ctor);
    if (!metadata) return undefined;
    return { priority: metadata.priority, ...(metadata.events && { keys: metadata.events }) };
};

/**
 * Interactions route through InteractionDispatcher.
 *
 * @internal
 */
export class EventDispatcher implements Initializeable, HmrAware {
    private readonly logger = new Logger('Events', { channel: 'events' });
    private isInitialized = false;

    private readonly eventMap = new Map<ValidNonInteractionKeys, RegisteredEventHandlerEntry[]>();
    private readonly middlewares = new MiddlewareRegistry<EventMiddlewareConstructor, ValidNonInteractionKeys>(
        eventMiddleware
    );
    private readonly onceRuns = new OnceTracker();
    private readonly attachedEvents = new Set<ValidNonInteractionKeys>();

    private readonly loader: HandlerLoader<
        EventHandlerConstructor,
        EventMiddlewareConstructor,
        ValidNonInteractionKeys
    >;

    public constructor(
        protected core: Core,
        private readonly inFlight: InFlight
    ) {
        const { events } = this.core.config.bot;
        this.loader = new HandlerLoader({
            handlersDir: events.path,
            middlewaresDir: events.middlewares,
            middlewares: this.middlewares,
            host: this.core,
            logger: this.logger,
            isHandler: (value): value is EventHandlerConstructor => this.isEventHandlerClass(value),
            isMiddleware: (value): value is EventMiddlewareConstructor => this.isMiddlewareClass(value),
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
        this.attachToClient();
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

    private unregisterHandler(handlerClass: EventHandlerConstructor): void {
        for (const [event, handlers] of this.eventMap) {
            const index = handlers.findIndex((h) => h.ctor === handlerClass);
            if (index === -1) continue;

            handlers.splice(index, 1);
            if (handlers.length === 0) {
                this.eventMap.delete(event);
            }
        }
    }

    private isEventHandlerClass(obj: unknown): obj is EventHandlerConstructor {
        return isHandlerFor(obj, 'gateway', 'event');
    }

    private isMiddlewareClass(obj: unknown): obj is EventMiddlewareConstructor {
        return isHandlerFor(obj, 'gateway', 'eventMiddleware');
    }

    private storeHandler(handlerClass: EventHandlerConstructor): true {
        // justified: @RegisterEvent is the only writer of this key
        const entries = Reflect.getMetadata(
            EventMetadataKey,
            handlerClass
        ) as RegisterEventMetadataEntry<ValidNonInteractionKeys>[];

        const register = (key: ValidNonInteractionKeys, frequency: EventFrequency): void => {
            let handlers = this.eventMap.get(key);
            if (!handlers) {
                handlers = [];
                this.eventMap.set(key, handlers);
            }

            handlers.push({
                ctor: handlerClass,
                frequency
            });

            // a post-init (hmr) registration can add an event without a client listener yet
            if (this.isInitialized && !this.attachedEvents.has(key)) {
                this.attachListener(key);
            }
        };

        for (const entry of entries) register(entry.event, entry.frequency);
        return true;
    }

    private attachToClient(): void {
        for (const [eventName] of this.eventMap) {
            this.attachListener(eventName);
        }
    }

    private attachListener(eventName: ValidNonInteractionKeys): void {
        if (this.attachedEvents.has(eventName)) return;
        this.attachedEvents.add(eventName);

        const handlerEntries = this.eventMap.get(eventName);
        this.logger.debug(
            `Attaching ${paint.sky.bold(eventName)} to the client with ${paint.mute(handlerEntries?.length ?? 0)} handler(s)`
        );

        this.core.bot.client.on(eventName, (...args: ClientEvents[typeof eventName]) => {
            void this.inFlight.admit(() =>
                this.processEvent(eventName, args).catch((caught: unknown) => this.reportUnhandled(caught, eventName))
            );
        });
    }

    private reportUnhandled(caught: unknown, name: ValidNonInteractionKeys): void {
        const error = asError(caught);
        this.logger.error(`[${paint.coral.bold('UNHANDLED ERROR AT ROOT')}] ${error.name}`, error.stack);
        this.core.bus[PublishDefault]('unhandledEventError', { error, name });
    }

    private async processEvent<KeyOfEvents extends ValidNonInteractionKeys>(
        eventName: KeyOfEvents,
        args: ClientEvents[KeyOfEvents]
    ): Promise<void> {
        const entries = this.eventMap.get(eventName)?.filter((entry) => !this.onceRuns.isSpent(entry, eventName));
        if (!entries?.length) return;

        await new EventRun({
            core: this.core,
            logger: this.logger,
            name: eventName,
            args,
            entries,
            middlewares: this.middlewares.chainFor(eventName),
            onceRuns: this.onceRuns
        }).run();
    }
}
