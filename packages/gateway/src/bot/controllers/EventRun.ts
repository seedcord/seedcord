import { DispatchContext, DispatchRun, resultFor, runHandlerGates } from '@seedcord/core/internal';
import { paint } from '@seedcord/errors';
import { HostPlugins } from '@seedcord/types/internal';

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
import type { DispatchEvent, EventDispatchResult, HandlerResult } from '@seedcord/core';
import type { FailedStep, OnceTracker } from '@seedcord/core/internal';
import type { Logger } from '@seedcord/logger';
import type { EventFrequency } from '@seedcord/types';
import type { ClientEvents } from 'discord.js';
import type { ExtractStrict, Promisable } from 'type-fest';

type HandlerPhase = ExtractStrict<DispatchEvent['phase'], 'gates' | 'handler'>;

export interface RegisteredEventHandlerEntry {
    readonly ctor: EventHandlerConstructor;
    readonly frequency: EventFrequency;
}

export interface EventRunConfig<Name extends ValidNonInteractionKeys> {
    readonly core: Core;
    readonly logger: Logger;
    readonly name: Name;
    readonly args: ClientEvents[Name];
    readonly entries: readonly RegisteredEventHandlerEntry[];
    readonly middlewares: readonly EventMiddlewareConstructor[];
    readonly onceRuns: OnceTracker;
}

type RunnableMiddleware = Pick<EventMiddleware, 'execute' | 'after'>;

// every throw only gets reported because a gateway event has nobody to reply to
export class EventRun<Name extends ValidNonInteractionKeys> extends DispatchRun<
    EventDispatchResult,
    RunnableMiddleware
> {
    constructor(private readonly config: EventRunConfig<Name>) {
        super(
            {
                core: config.core,
                logger: config.logger,
                dispatch: new DispatchContext('event', config.name),
                origin: eventOrigin(deriveEventActor(config.args))
            },
            null
        );
        reportEventDispatching(config.core, this.scope.dispatch.id, config.name, config.args);
    }

    protected async steps(): Promise<EventDispatchResult> {
        const { core, name, args, entries, middlewares, onceRuns } = this.config;
        const { dispatch } = this.scope;
        await this.members();
        await this.middleware(
            middlewares.map((Middleware) => ({
                name: Middleware.name,
                build: () => new Middleware(args, core, dispatch)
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
        const { core, args } = this.config;
        handleEventFault(caught, { handlerName: step, args, dispatch: this.scope.dispatch }, core);
    }

    protected publish(result: EventDispatchResult, durationMs: number): void {
        reportEventDispatched(this.config.core, this.scope.dispatch.id, this.config.name, result, durationMs);
    }

    // each handler gets its own result because the others keep running when one fails
    private async runHandler(Ctor: EventHandlerConstructor): Promise<HandlerResult> {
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

    private async handlerSteps(Ctor: EventHandlerConstructor): Promise<FailedStep | null> {
        const { core, logger, name, args } = this.config;
        const { dispatch } = this.scope;
        logger.trace(`Processing ${paint.sky.bold(name)} with ${paint.mute(Ctor.name)}`);
        const handler = core[HostPlugins].assertMembersKept(
            // the cast is safe because the handler registry lists this class only under this event
            new (Ctor as ConstructableEventHandler)(args, core, dispatch),
            dispatch
        );
        const step = (phase: HandlerPhase, run: () => Promisable<void>): Promise<FailedStep | null> =>
            this.step(phase, Ctor.name, run, () => Ctor.name);
        const gatesFailed = await step('gates', () =>
            runHandlerGates(Ctor, eventGateContext(name, args, core, dispatch))
        );
        return gatesFailed ?? step('handler', () => handler.execute());
    }
}
