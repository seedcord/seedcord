import { paint } from '@seedcord/errors';
import { HostPlugins } from '@seedcord/types/internal';

import { runInteractionGates } from '#gates/runGates';
import { FaultBoundary } from '#src/notices/FaultBoundary';

import { DispatchRun } from './DispatchRun';
import { DispatchTelemetry } from './DispatchTelemetry';
import { resultFor } from './runAfter';

import type { GateContextBase } from '#gates/Gate';
import type { AnyHandler, AnyHandlerCtor } from '#src/handlers/BaseHandler';
import type { InteractionMiddleware } from '#src/handlers/interaction/InteractionMiddleware';
import type { FaultDetails, FaultSender } from '#src/notices/FaultBoundary';
import type { InteractionDispatch } from './DispatchContext';
import type { DispatchOrigin } from './DispatchOrigin';
import type { DispatchResult } from './dispatchResult';
import type { DispatchScope, MiddlewareStep } from './DispatchRun';
import type { SetNonNullable } from 'type-fest';

type RunnableMiddleware = Pick<InteractionMiddleware, 'execute' | 'after'>;

// the transport builds these where the event and the class still have their kind's types
interface RepliableTarget {
    readonly sender: FaultSender;
    gateContext(): GateContextBase;
    handler(): AnyHandler;
    readonly middlewares: readonly MiddlewareStep<RunnableMiddleware>[];
}

// discord doesn't give autocomplete a reply target
interface AutocompleteTarget {
    readonly responder: { clear(): Promise<void> };
    handler(): AnyHandler;
}

export interface InteractionRunConfig extends DispatchScope {
    readonly dispatch: InteractionDispatch;
    readonly customId: string | null;
    readonly HandlerCtor: AnyHandlerCtor;
    readonly interactionId: string;
    readonly origin: SetNonNullable<DispatchOrigin, 'userId'>;
    readonly target: RepliableTarget | AutocompleteTarget;
    faultDetails(): FaultDetails;
}

export class InteractionRun extends DispatchRun<DispatchResult, RunnableMiddleware> {
    private readonly telemetry: DispatchTelemetry;
    private readonly boundary: FaultBoundary;

    constructor(private readonly config: InteractionRunConfig) {
        super(config, config.HandlerCtor.name);
        const { core, dispatch } = config;
        this.telemetry = DispatchTelemetry.start(core.bus, config);
        this.boundary = new FaultBoundary(core, core.config.errors?.ignoreApiCodes, dispatch, () =>
            config.faultDetails()
        );
    }

    protected async steps(): Promise<DispatchResult> {
        const { HandlerCtor, core, dispatch, logger, target } = this.config;
        this.warnIfUnhandled();
        logger.traceLazy(() => `Processing ${paint.sky.bold(dispatch.routeId)} with ${paint.mute(HandlerCtor.name)}`);
        await this.members();
        // built before the middleware so a constructor that throws skips the chain
        const handler = core[HostPlugins].assertMembersKept(target.handler(), dispatch);
        if (!('responder' in target)) {
            await this.middleware(target.middlewares);
            await this.phase('gates', () => runInteractionGates(HandlerCtor, dispatch, () => target.gateContext()));
        }
        await this.phase('handler', () => handler.execute());
        return { outcome: 'handled' };
    }

    protected failed(caught: unknown): DispatchResult {
        return resultFor(caught);
    }

    protected answer(caught: unknown): Promise<void> {
        const { target } = this.config;
        return 'responder' in target
            ? this.boundary.answerWithEmptyChoices(caught, () => target.responder.clear())
            : this.boundary.answerWithReply(caught, target.sender);
    }

    protected report(caught: unknown): void {
        this.boundary.report(caught);
    }

    protected publish(result: DispatchResult, durationMs: number): void {
        this.telemetry.finish(result.outcome, durationMs);
    }

    private warnIfUnhandled(): void {
        const { dispatch, customId, HandlerCtor, logger } = this.config;
        if (!dispatch.fallback) return;
        // an empty route means seedcord didn't make the interaction's custom ID
        if (dispatch.route === '') {
            logger.warn(`${paint.sky.bold(dispatch.kind)} has invalid customId: ${paint.mute(String(customId))}`);
            return;
        }
        logger.warn(`No handler found for ${paint.sky.bold(dispatch.routeId)}. Falling back to ${HandlerCtor.name}.`);
    }
}
