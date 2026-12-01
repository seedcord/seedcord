import { paint } from '@seedcord/errors';
import { HostPlugins } from '@seedcord/types/internal';

import { runInteractionGates } from '#gates/runGates';
import { FaultBoundary } from '#src/notices/FaultBoundary';
import { brokeAroundDispatch } from '#src/plugin/runAroundDispatch';

import { DispatchTelemetry } from './DispatchTelemetry';
import { resultFor, runAfter } from './runAfter';

import type { GateContextBase } from '#gates/Gate';
import type { CoreBase } from '#interfaces/CoreBase';
import type { FaultDetails, FaultSender } from '#src/notices/FaultBoundary';
import type { InteractionDispatch } from './DispatchContext';
import type { DispatchOrigin } from './DispatchOrigin';
import type { DispatchResult } from './dispatchResult';
import type { Logger } from '@seedcord/logger';
import type { Promisable, SetNonNullable } from 'type-fest';

interface RunnableHandler {
    execute(): Promisable<void>;
}

interface RunnableMiddleware extends RunnableHandler {
    after?(result: DispatchResult): Promisable<void>;
}

type Answer = (caught: unknown) => Promise<void>;

const HANDLED: DispatchResult = { outcome: 'handled' };

// the transport builds these where the event and the class still have their kind's types
interface RepliableTarget {
    readonly sender: FaultSender;
    gateContext(): GateContextBase;
    handler(): RunnableHandler;
    readonly middlewares: readonly (() => RunnableMiddleware)[];
}

// discord doesn't give autocomplete a reply target
interface AutocompleteTarget {
    readonly responder: { clear(): Promise<void> };
    handler(): RunnableHandler;
}

export interface InteractionRunConfig {
    readonly dispatch: InteractionDispatch;
    readonly core: CoreBase;
    readonly customId: string | null;
    readonly HandlerCtor: { readonly name: string };
    readonly logger: Logger;
    readonly interactionId: string;
    readonly origin: SetNonNullable<DispatchOrigin, 'userId'>;
    readonly target: RepliableTarget | AutocompleteTarget;
    faultDetails(): FaultDetails;
}

export class InteractionRun {
    private readonly ran: RunnableMiddleware[] = [];
    private started = false;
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
        const { core, dispatch, HandlerCtor } = this.config;
        try {
            await core[HostPlugins].aroundDispatch(
                () => ({ phase: 'dispatch', handler: HandlerCtor.name, dispatch }),
                () => this.work()
            );
        } catch (caught) {
            if (!brokeAroundDispatch(caught)) throw caught;
            // only report a hook that broke after the work answered the user
            if (this.started) this.boundary.report(caught);
            else await this.finish(caught);
        }
    }

    private async work(): Promise<DispatchResult> {
        this.started = true;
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
        await core[HostPlugins].buildMembers(dispatch, origin);
        const handler = core[HostPlugins].assertMembersKept(target.handler(), dispatch);
        if (!('responder' in target)) {
            await this.runMiddlewares(target.middlewares);
            await runInteractionGates(HandlerCtor, target.gateContext());
        }
        await handler.execute();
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
