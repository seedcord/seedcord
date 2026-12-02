import { paint } from '@seedcord/errors';
import { HostPlugins } from '@seedcord/types/internal';

import { runInteractionGates } from '#gates/runGates';
import { FaultBoundary } from '#src/notices/FaultBoundary';

import { DispatchTelemetry } from './DispatchTelemetry';
import { resultFor, runAfter } from './runAfter';

import type { GateContextBase } from '#gates/Gate';
import type { AnyHandler, AnyHandlerCtor } from '#gates/matching';
import type { CoreBase } from '#interfaces/CoreBase';
import type { InteractionMiddleware } from '#src/handlers/interaction/InteractionMiddleware';
import type { FaultDetails, FaultSender } from '#src/notices/FaultBoundary';
import type { InteractionDispatch } from './DispatchContext';
import type { DispatchEvent } from './DispatchEvent';
import type { DispatchOrigin } from './DispatchOrigin';
import type { DispatchResult } from './dispatchResult';
import type { Logger } from '@seedcord/logger';
import type { Promisable, SetNonNullable } from 'type-fest';

type RunnableMiddleware = Pick<InteractionMiddleware, 'execute' | 'after'>;

type Answer = (caught: unknown) => Promise<void>;

const HANDLED: DispatchResult = { outcome: 'handled' };

async function settledStep(step: () => Promisable<void>): Promise<DispatchResult> {
    try {
        await step();
        return HANDLED;
    } catch (caught) {
        return resultFor(caught);
    }
}

// the transport builds these where the event and the class still have their kind's types
interface RepliableTarget {
    readonly sender: FaultSender;
    gateContext(): GateContextBase;
    handler(): AnyHandler;
    readonly middlewares: readonly (() => RunnableMiddleware)[];
}

// discord doesn't give autocomplete a reply target
interface AutocompleteTarget {
    readonly responder: { clear(): Promise<void> };
    handler(): AnyHandler;
}

export interface InteractionRunConfig {
    readonly dispatch: InteractionDispatch;
    readonly core: CoreBase;
    readonly customId: string | null;
    readonly HandlerCtor: AnyHandlerCtor;
    readonly logger: Logger;
    readonly interactionId: string;
    readonly origin: SetNonNullable<DispatchOrigin, 'userId'>;
    readonly target: RepliableTarget | AutocompleteTarget;
    faultDetails(): FaultDetails;
}

export class InteractionRun {
    private readonly ran: RunnableMiddleware[] = [];
    private readonly telemetry: DispatchTelemetry;
    private readonly boundary: FaultBoundary;
    private readonly answer: Answer;

    constructor(private readonly config: InteractionRunConfig) {
        const { core, dispatch, target } = config;
        this.telemetry = DispatchTelemetry.start(core.bus, config);
        this.boundary = new FaultBoundary(core, core.config.errors?.ignoreApiCodes, dispatch, () =>
            config.faultDetails()
        );
        this.answer =
            'responder' in target
                ? (caught) => this.boundary.answerWithEmptyChoices(caught, () => target.responder.clear())
                : (caught) => this.boundary.answerWithReply(caught, target.sender);
    }

    public async run(): Promise<void> {
        await this.around(
            'dispatch',
            () => this.work(),
            (caught) => this.finish(caught)
        );
    }

    private around(
        phase: DispatchEvent['phase'],
        work: () => Promise<DispatchResult>,
        fail: (caught: unknown) => Promisable<DispatchResult>
    ): Promise<DispatchResult> {
        const { core, dispatch, HandlerCtor } = this.config;
        return core[HostPlugins].aroundDispatch(() => ({ phase, handler: HandlerCtor.name, dispatch }), work, {
            fail,
            report: (caught) => this.boundary.report(caught)
        });
    }

    private async work(): Promise<DispatchResult> {
        this.warnIfUnhandled();
        try {
            await this.steps();
        } catch (caught) {
            return this.finish(caught);
        }
        this.telemetry.finish('handled');
        await runAfter(this.ran, HANDLED, this.config.logger);
        return HANDLED;
    }

    private async steps(): Promise<void> {
        const { HandlerCtor, core, dispatch, logger, origin, target } = this.config;
        logger.trace(`Processing ${paint.sky.bold(dispatch.routeId)} with ${paint.mute(HandlerCtor.name)}`);
        await this.phase('members', () => core[HostPlugins].buildMembers(dispatch, origin));
        // built before the middleware so a constructor that throws skips the chain
        const handler = core[HostPlugins].assertMembersKept(target.handler(), dispatch);
        if (!('responder' in target)) {
            await this.phase('middleware', () => this.runMiddlewares(target.middlewares));
            await this.phase('gates', () => runInteractionGates(HandlerCtor, target.gateContext()));
        }
        await this.phase('handler', () => handler.execute());
    }

    // a failed step throws again here so work() answers it
    private async phase(phase: DispatchEvent['phase'], step: () => Promisable<void>): Promise<void> {
        const result = await this.around(phase, () => settledStep(step), resultFor);
        if (result.outcome !== 'handled') throw result.caught;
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

    private async runMiddlewares(middlewares: RepliableTarget['middlewares']): Promise<void> {
        const { core, dispatch } = this.config;
        for (const build of middlewares) {
            const middleware = core[HostPlugins].assertMembersKept(build(), dispatch);
            // pushed before the await because a middleware that throws still gets its after()
            this.ran.push(middleware);
            await middleware.execute();
        }
    }

    private async finish(caught: unknown): Promise<DispatchResult> {
        const result = resultFor(caught);
        try {
            await this.answer(caught);
        } finally {
            this.telemetry.finish(result.outcome);
            await runAfter(this.ran, result, this.config.logger);
        }
        return result;
    }
}
