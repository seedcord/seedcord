import {
    DispatchContext,
    EventMetadataKey,
    eventMiddlewareMetaOf,
    eventResultFor,
    HandlerLoader,
    isHandlerFor,
    MiddlewareRegistry,
    OnceTracker,
    PublishDefault,
    resultFor,
    runAfter,
    runHandlerGates
} from '@seedcord/core/internal';
import { paint } from '@seedcord/errors';
import { Logger } from '@seedcord/logger';
import { HostPlugins } from '@seedcord/types/internal';
import { asError } from '@seedcord/utils/internal';

import { eventGateContext, eventOrigin } from '#bot/gates/context';
import { handleEventFault } from '#bot/handleEventFault';
import { reportEventDispatched, reportEventDispatching } from '#bot/reportEventDispatch';
import { deriveEventActor } from '#miscellaneous/deriveEventActor';

import type {
    ConstructableEventHandler,
    EventHandlerConstructor,
    EventMiddlewareConstructor
} from '#handlers/constructors';
import type { EventMiddleware } from '#handlers/event';
import type { ValidNonInteractionKeys } from '#handlers/interactionTypes';
import type { Core } from '#interfaces/Core';
import type { DispatchResult, HandlerResult } from '@seedcord/core';
import type { Initializeable, MiddlewareRegistrationOf, RegisterEventMetadataEntry } from '@seedcord/core/internal';
import type { InFlight } from '@seedcord/core/node/internal';
import type { EventFrequency, HmrAware, HmrUpdateEvent } from '@seedcord/types';
import type { ClientEvents } from 'discord.js';

const eventMiddleware: MiddlewareRegistrationOf<EventMiddlewareConstructor, ValidNonInteractionKeys> = (ctor) => {
    const metadata = eventMiddlewareMetaOf<ValidNonInteractionKeys>(ctor);
    if (!metadata) return undefined;
    return { priority: metadata.priority, ...(metadata.events && { keys: metadata.events }) };
};

interface RegisteredEventHandlerEntry {
    readonly ctor: EventHandlerConstructor;
    readonly frequency: EventFrequency;
}

// eventDispatched and the middleware after() calls read these once the event finishes
interface EventRun {
    readonly ran: EventMiddleware[];
    readonly handlers: HandlerResult[];
    stopped: { caught: unknown } | null;
}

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

    private async buildMembers(args: unknown, dispatch: DispatchContext): Promise<{ caught: unknown } | null> {
        try {
            await this.core[HostPlugins].buildMembers(dispatch, eventOrigin(deriveEventActor(args)));
            return null;
        } catch (caught) {
            handleEventFault(caught, { handlerName: 'dispatchMembers', args, dispatch }, this.core);
            return { caught };
        }
    }

    // a returned value is the throw that stopped the event before any handler ran
    private async runMiddlewares<KeyOfEvents extends ValidNonInteractionKeys>(
        eventName: KeyOfEvents,
        args: ClientEvents[KeyOfEvents],
        dispatch: DispatchContext,
        ran: EventMiddleware[]
    ): Promise<{ caught: unknown } | null> {
        for (const Middleware of this.middlewares.chainFor(eventName)) {
            try {
                const middleware = this.core[HostPlugins].assertMembersKept(
                    new Middleware(args, this.core, dispatch),
                    dispatch
                );
                // pushed before the await because a middleware that throws still gets its after()
                ran.push(middleware);
                await middleware.execute();
            } catch (caught) {
                handleEventFault(caught, { handlerName: Middleware.name, args, dispatch }, this.core);
                return { caught };
            }
        }

        return null;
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
        const startedAt = performance.now();
        const handlerEntries = this.eventMap.get(eventName);
        if (!handlerEntries || handlerEntries.length === 0) return;

        const handlersToExecute = handlerEntries.filter((entry) => !this.onceRuns.isSpent(entry, eventName));

        if (handlersToExecute.length === 0) return;

        const dispatch = new DispatchContext('event', eventName);
        reportEventDispatching(this.core, dispatch.id, eventName, args);

        const eventRun: EventRun = { ran: [], handlers: [], stopped: null };
        const reportHook = (caught: unknown): void =>
            handleEventFault(caught, { handlerName: 'aroundDispatch', args, dispatch }, this.core);

        try {
            await this.core[HostPlugins].aroundDispatch(
                () => ({ phase: 'dispatch', handler: null, dispatch }),
                () => this.runEvent(eventName, args, dispatch, handlersToExecute, eventRun),
                {
                    fail: (caught) => {
                        reportHook(caught);
                        eventRun.stopped = { caught };
                        return resultFor(caught);
                    },
                    report: reportHook
                }
            );
        } finally {
            const result = eventResultFor(eventRun.stopped, eventRun.handlers);
            reportEventDispatched(this.core, dispatch.id, eventName, result, startedAt);
            await runAfter(eventRun.ran, result, this.logger);
        }
    }

    // next() gets the middleware chain's outcome. the handlers array holds each handler's own result
    private async runEvent<KeyOfEvents extends ValidNonInteractionKeys>(
        eventName: KeyOfEvents,
        args: ClientEvents[KeyOfEvents],
        dispatch: DispatchContext,
        entries: readonly RegisteredEventHandlerEntry[],
        eventRun: EventRun
    ): Promise<DispatchResult> {
        eventRun.stopped =
            (await this.buildMembers(args, dispatch)) ??
            (await this.runMiddlewares(eventName, args, dispatch, eventRun.ran));
        if (eventRun.stopped) return resultFor(eventRun.stopped.caught);

        // another dispatch may have claimed a once handler during the runMiddlewares await
        const claimed = entries.filter((entry) => this.onceRuns.claim(entry, eventName));
        const results = claimed.map((entry) => this.processHandler(eventName, entry.ctor, args, dispatch));
        eventRun.handlers.push(...(await Promise.all(results)));
        return { outcome: 'handled' };
    }

    private processHandler<KeyOfEvents extends ValidNonInteractionKeys>(
        eventName: KeyOfEvents,
        Ctor: EventHandlerConstructor,
        args: ClientEvents[KeyOfEvents],
        dispatch: DispatchContext
    ): Promise<HandlerResult> {
        const reportHook = (caught: unknown): void =>
            handleEventFault(caught, { handlerName: Ctor.name, args, dispatch }, this.core);
        return this.core[HostPlugins].aroundDispatch(
            () => ({ phase: 'handler', handler: Ctor.name, dispatch }),
            () => this.runHandler(eventName, Ctor, args, dispatch),
            {
                fail: (caught) => {
                    reportHook(caught);
                    return { handler: Ctor.name, ...resultFor(caught) };
                },
                report: reportHook
            }
        );
    }

    private async runHandler<KeyOfEvents extends ValidNonInteractionKeys>(
        eventName: KeyOfEvents,
        Ctor: EventHandlerConstructor,
        args: ClientEvents[KeyOfEvents],
        dispatch: DispatchContext
    ): Promise<HandlerResult> {
        try {
            this.logger.trace(`Processing ${paint.sky.bold(eventName)} with ${paint.mute(Ctor.name)}`);
            const handler = this.core[HostPlugins].assertMembersKept(
                // the event map paired this name with this class
                new (Ctor as ConstructableEventHandler)(args, this.core, dispatch),
                dispatch
            );
            const eventCtx = eventGateContext(eventName, args, this.core, dispatch);
            await runHandlerGates(Ctor, eventCtx);
            await handler.execute();
            return { handler: Ctor.name, outcome: 'handled' };
        } catch (caught) {
            handleEventFault(caught, { handlerName: Ctor.name, args, dispatch }, this.core);
            return { handler: Ctor.name, ...resultFor(caught) };
        }
    }
}
