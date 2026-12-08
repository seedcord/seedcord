import { paint } from '@seedcord/errors';
import { HostPlugins } from '@seedcord/types/internal';

import { runHandlerGates } from '#gates/runGates';

import { DispatchContext } from './DispatchContext';
import { DispatchRun } from './DispatchRun';
import { resultFor } from './runAfter';

import type { EventHandler } from '#src/handlers/event/EventHandler';
import type { EventMiddleware } from '#src/handlers/event/EventMiddleware';
import type { EventName, HandlerLens } from '#src/handlers/HandlerLens';
import type { DispatchEvent } from './DispatchEvent';
import type { EventDispatchResult, HandlerResult } from './dispatchResult';
import type { FailedStep } from './DispatchRun';
import type { EventTransport, EventHandlerCtor, EventMiddlewareCtor } from './EventDispatcher';
import type { OnceTracker } from './OnceTracker';
import type { Logger } from '@seedcord/logger';
import type { EventFrequency, TypedConstructor } from '@seedcord/types';
import type { ExtractStrict, Promisable } from 'type-fest';

type HandlerPhase = ExtractStrict<DispatchEvent['phase'], 'gates' | 'handler'>;

export interface RegisteredEventHandlerEntry<Lens extends HandlerLens> {
    readonly ctor: EventHandlerCtor<Lens>;
    readonly frequency: EventFrequency;
}

interface EventRunConfig<Lens extends HandlerLens, Name extends EventName<Lens>> {
    readonly transport: EventTransport<Lens>;
    readonly logger: Logger;
    readonly name: Name;
    readonly args: Lens['events'][Name];
    readonly entries: readonly RegisteredEventHandlerEntry<Lens>[];
    readonly middlewares: readonly EventMiddlewareCtor<Lens>[];
    readonly onceRuns: OnceTracker;
}

type RunnableMiddleware = Pick<EventMiddleware<string, HandlerLens>, 'execute' | 'after'>;

// answer() only reports a throw. Discord isn't waiting for a reply to an event
export class EventRun<Lens extends HandlerLens, Name extends EventName<Lens>> extends DispatchRun<
    EventDispatchResult,
    RunnableMiddleware
> {
    constructor(private readonly config: EventRunConfig<Lens, Name>) {
        const { transport, name, args } = config;
        super(
            {
                core: transport.core,
                logger: config.logger,
                dispatch: new DispatchContext('event', name),
                origin: transport.origin(args)
            },
            null
        );
        transport.dispatching(this.scope.dispatch.id, name, args);
    }

    protected async steps(): Promise<EventDispatchResult> {
        const { transport, name, args, entries, middlewares, onceRuns } = this.config;
        const { dispatch } = this.scope;
        await this.members();
        await this.middleware(
            middlewares.map((Middleware) => ({
                name: Middleware.name,
                build: () => new Middleware(args, transport.core, dispatch)
            }))
        );
        // another dispatch may have claimed a once handler during the middleware's awaits
        const claimed = entries.filter((entry) => onceRuns.claim(entry, name));
        const handlers = await Promise.all(claimed.map(({ ctor }) => this.runHandler(ctor)));
        return { outcome: 'handled', handlers };
    }

    protected failed(caught: unknown): EventDispatchResult {
        return { ...resultFor(caught), handlers: [] };
    }

    protected answer(caught: unknown, step: string): void {
        this.report(caught, step);
    }

    protected report(caught: unknown, step: string): void {
        const { transport, args } = this.config;
        transport.reportFault(caught, { handlerName: step, args, dispatch: this.scope.dispatch });
    }

    protected publish(result: EventDispatchResult, durationMs: number): void {
        this.config.transport.dispatched(this.scope.dispatch.id, this.config.name, result, durationMs);
    }

    // each handler gets its own result because the others keep running when one fails
    private async runHandler(Ctor: EventHandlerCtor<Lens>): Promise<HandlerResult> {
        let failed: FailedStep | null;
        try {
            failed = await this.handlerSteps(Ctor);
        } catch (caught) {
            failed = { ...resultFor(caught), step: Ctor.name };
        }
        if (!failed) return { handler: Ctor.name, outcome: 'handled' };
        this.report(failed.caught, failed.step);
        return { handler: Ctor.name, outcome: failed.outcome, caught: failed.caught };
    }

    private async handlerSteps(Ctor: EventHandlerCtor<Lens>): Promise<FailedStep | null> {
        const { transport, logger, name, args } = this.config;
        const { dispatch } = this.scope;
        logger.trace(`Processing ${paint.sky.bold(name)} with ${paint.mute(Ctor.name)}`);
        // the cast is safe because the handler registry lists this class only under this event
        const Handler = Ctor as TypedConstructor<typeof EventHandler<Name, Lens>>;
        const handler = transport.core[HostPlugins].assertMembersKept(
            new Handler(args, transport.core, dispatch),
            dispatch
        );
        const step = (phase: HandlerPhase, run: () => Promisable<void>): Promise<FailedStep | null> =>
            this.step(phase, Ctor.name, run, () => Ctor.name);
        const gatesFailed = await step('gates', () =>
            runHandlerGates(Ctor, transport.gateContext(name, args, dispatch))
        );
        return gatesFailed ?? step('handler', () => handler.execute());
    }
}
