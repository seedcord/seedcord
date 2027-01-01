import { HostPlugins } from '@seedcord/types/internal';

import { resultFor, runAfter } from './runAfter';

import type { CoreBase } from '#interfaces/CoreBase';
import type { AnyHandler } from '#src/handlers/BaseHandler';
import type { DispatchContext } from './DispatchContext';
import type { DispatchEvent } from './DispatchEvent';
import type { DispatchOrigin } from './DispatchOrigin';
import type { DispatchResult } from './dispatchResult';
import type { Afterable, DispatchFailure } from './runAfter';
import type { Logger } from '@seedcord/logger';
import type { Promisable, Simplify } from 'type-fest';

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

// a failure keeps the step's name because an event fault reports which step threw
export type FailedStep = Simplify<DispatchFailure & { readonly step: string }>;

// work() unwraps this before anything reports it
class StepFailure extends Error {
    constructor(readonly failed: FailedStep) {
        super(failed.step);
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

    private around<Outcome extends DispatchResult>(
        phase: Phase,
        handler: string | null,
        work: () => Promise<Outcome>,
        beforeWork: (caught: unknown) => Promisable<Outcome>
    ): Promise<Outcome> {
        const { core, dispatch } = this.scope;
        return core[HostPlugins].around.dispatch(() => ({ phase, handler, dispatch }), work, {
            beforeWork,
            afterWork: (caught) => this.report(caught, HOOK_STEP)
        });
    }

    // the hook gets blamed until next() starts the step.
    // name() runs late because the chain updates the middleware name before each one runs
    protected async step(
        phase: Phase,
        handler: string | null,
        run: () => Promisable<void>,
        name: () => string
    ): Promise<FailedStep | null> {
        let blamed = (): string => HOOK_STEP;
        const result = await this.around(
            phase,
            handler,
            () => {
                blamed = name;
                return settledStep(run);
            },
            resultFor
        );
        return result.outcome === 'handled' ? null : { ...result, step: blamed() };
    }

    // throws on a failed step so that work() stops and finish() answers it
    protected async phase(phase: Phase, run: () => Promisable<void>, name = (): string => phase): Promise<void> {
        const failed = await this.step(phase, this.handler, run, name);
        if (failed) throw new StepFailure(failed);
    }

    // a plugin's aroundDispatch gets every phase, even one without work
    private skips(hasWork: boolean): boolean {
        return !hasWork && !this.scope.core[HostPlugins].around.hooksDispatch;
    }

    protected async members(): Promise<void> {
        const { core, dispatch, origin } = this.scope;
        if (this.skips(core[HostPlugins].hasMembers)) return;
        await this.phase(
            'members',
            () => core[HostPlugins].buildMembers(dispatch, origin),
            () => 'dispatchMembers'
        );
    }

    protected async middleware(steps: readonly MiddlewareStep<Middleware>[]): Promise<void> {
        if (this.skips(steps.length > 0)) return;
        const { core, dispatch } = this.scope;
        let running = '';
        await this.phase(
            'middleware',
            async () => {
                for (const entry of steps) {
                    running = entry.name;
                    const middleware = core[HostPlugins].assertMembersKept(entry.build(), dispatch);
                    // pushed before the await so a middleware still gets it after() if it throws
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
            if (thrown instanceof StepFailure) return this.finish(thrown.failed.caught, thrown.failed.step);
            return this.finish(thrown, 'dispatch');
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
