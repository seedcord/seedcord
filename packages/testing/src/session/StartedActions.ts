import { paint } from '@seedcord/errors';

import { setupProblem } from '#src/setupProblem';

class Action<Result> extends Promise<Result> {
    public wasAwaited = false;
    public isRunning = true;

    // javascript calls this for an await, a catch() and a Promise.all()
    // eslint-disable-next-line unicorn/no-thenable -- every promise has a then()
    public override then<Value = Result, Reason = never>(
        onFulfilled?: ((value: Result) => Value | PromiseLike<Value>) | null,
        onRejected?: ((reason: unknown) => Reason | PromiseLike<Reason>) | null
    ): Promise<Value | Reason> {
        this.wasAwaited = true;
        return super.then(onFulfilled, onRejected);
    }
}

export class StartedActions {
    private readonly started = new Map<Action<unknown>, Error>();

    constructor(private readonly untilJumped: () => Promise<void>) {}

    // `call` is what the test wrote, like alice.slash()
    public run<Result>(call: string, start: () => Promise<Result>): Promise<Result> {
        const action = new Action<Result>((resolve, reject) => {
            const end = (settle: () => void): void => {
                action.isRunning = false;
                settle();
            };
            start().then(
                (result) => end(() => resolve(result)),
                // reject after the jump, otherwise Node reports the error as unhandled because the test still waits for
                // advance()
                (error: unknown) => void this.untilJumped().then(() => end(() => reject(error)))
            );
        });
        // created here because its stack has to point at the call in the test
        const problem = setupProblem(
            `This test didn't wait for ${paint.bold(call)}. Put ${paint.bold('await')} before it, otherwise the test can check the result before the bot is done. If the call is in an async function, the test has to await that one too. A ${paint.bold('forEach()')} never waits, so use a ${paint.bold('for...of')} loop there. If the test has to do something while the bot is still working, keep the promise and await it later.`
        );
        this.started.set(action, problem);
        return action;
    }

    // call this before the bot stops because stopping it also waits for actions that are still running
    public findForgotten(): Error | undefined {
        for (const [action, problem] of this.started) if (action.isRunning || !action.wasAwaited) return problem;
        return undefined;
    }
}
