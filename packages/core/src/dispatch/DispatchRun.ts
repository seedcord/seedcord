import { HostPlugins } from '@seedcord/types/internal';

import { resultFor, runAfter } from './runAfter';

import type { CoreBase } from '#interfaces/CoreBase';
import type { AnyHandler } from '#src/handlers/BaseHandler';
import type { DispatchContext } from './DispatchContext';
import type { DispatchEvent } from './DispatchEvent';
import type { DispatchOrigin } from './DispatchOrigin';
import type { DispatchResult } from './dispatchResult';
import type { Afterable } from './runAfter';
import type { Logger } from '@seedcord/logger';
import type { Promisable } from 'type-fest';

type Phase = DispatchEvent['phase'];

const HANDLED: DispatchResult = { outcome: 'handled' };
const HOOK_STEP = 'aroundDispatch';

async function settledStep(step: () => Promisable<void>): Promise<DispatchResult> {
    try {
        await step();
        return HANDLED;
    } catch (caught) {
        return resultFor(caught);
    }
}

// work() unwraps this before anything reports it. an event fault needs the step's name
class StepFailure extends Error {
    constructor(
        readonly caught: unknown,
        readonly step: string
    ) {
        super(step);
    }
}

export interface MiddlewareStep<Middleware> {
    readonly name: string;
    build(): Middleware;
}

export interface DispatchScope {
    readonly core: CoreBase;
    readonly dispatch: DispatchContext;
    readonly origin: DispatchOrigin;
    readonly logger: Logger;
}

// one dispatch of an interaction or an event. the subclass sets the order of the steps and how a throw gets answered
export abstract class DispatchRun<Result extends DispatchResult, Middleware extends AnyHandler & Afterable<Result>> {
    private readonly ran: Middleware[] = [];
    // a hook that breaks before work() starts leaves this null
    private workStartedAt: number | null = null;

    protected constructor(
        protected readonly scope: DispatchScope,
        private readonly handler: string | null
    ) {}

    public async run(): Promise<void> {
        await this.around(
            'dispatch',
            this.handler,
            () => this.work(),
            (caught) => this.finish(caught, HOOK_STEP)
        );
    }

    protected abstract steps(): Promise<Result>;

    protected abstract failed(caught: unknown): Result;

    protected abstract answer(caught: unknown, step: string): Promisable<void>;

    // the user already has an answer coming when this runs
    protected abstract report(caught: unknown, step: string): void;

    // durationMs counts from the start of work(). the outer dispatch call's hooks run before that
    protected abstract publish(result: Result, durationMs: number): void;

    protected around<Outcome extends DispatchResult>(
        phase: Phase,
        handler: string | null,
        work: () => Promise<Outcome>,
        fail: (caught: unknown) => Promisable<Outcome>
    ): Promise<Outcome> {
        const { core, dispatch } = this.scope;
        return core[HostPlugins].aroundDispatch(() => ({ phase, handler, dispatch }), work, {
            fail,
            report: (caught) => this.report(caught, handler ?? HOOK_STEP)
        });
    }

    // event handlers use this because the others keep running when one of them fails
    protected settled(phase: Phase, handler: string, step: () => Promisable<void>): Promise<DispatchResult> {
        return this.around(phase, handler, () => settledStep(step), resultFor);
    }

    // throws on a failed step so that work() stops and finish() answers it
    protected async phase(
        phase: Phase,
        step: () => Promisable<void>,
        stepName: () => string = () => phase
    ): Promise<void> {
        const result = await this.around(
            phase,
            this.handler,
            () => settledStep(step),
            (caught) => {
                throw new StepFailure(caught, HOOK_STEP);
            }
        );
        if (result.outcome !== 'handled') throw new StepFailure(result.caught, stepName());
    }

    protected members(): Promise<void> {
        const { core, dispatch, origin } = this.scope;
        return this.phase(
            'members',
            () => core[HostPlugins].buildMembers(dispatch, origin),
            () => 'dispatchMembers'
        );
    }

    protected middleware(steps: readonly MiddlewareStep<Middleware>[]): Promise<void> {
        const { core, dispatch } = this.scope;
        let running = '';
        return this.phase(
            'middleware',
            async () => {
                for (const entry of steps) {
                    running = entry.name;
                    const middleware = core[HostPlugins].assertMembersKept(entry.build(), dispatch);
                    // pushed before the await because a middleware that throws still gets its after()
                    this.ran.push(middleware);
                    await middleware.execute();
                }
            },
            () => running
        );
    }

    private async work(): Promise<Result> {
        this.workStartedAt = performance.now();
        let result: Result;
        try {
            result = await this.steps();
        } catch (thrown) {
            const { caught, step } = thrown instanceof StepFailure ? thrown : new StepFailure(thrown, 'dispatch');
            return this.finish(caught, step);
        }
        await this.settle(result);
        return result;
    }

    private async finish(caught: unknown, step: string): Promise<Result> {
        const result = this.failed(caught);
        try {
            await this.answer(caught, step);
        } finally {
            await this.settle(result);
        }
        return result;
    }

    private async settle(result: Result): Promise<void> {
        this.publish(result, this.workStartedAt === null ? 0 : performance.now() - this.workStartedAt);
        await runAfter(this.ran, result, this.scope.logger);
    }
}
