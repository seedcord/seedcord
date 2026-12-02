import { SeedcordErrorCode, isSeedcordError } from '@seedcord/errors';
import { SeedcordError, type SeedcordErrorArguments } from '@seedcord/errors/internal';
import { asError } from '@seedcord/utils/internal';

import type { DispatchEvent } from '#src/dispatch/DispatchEvent';
import type { DispatchResult } from '#src/dispatch/dispatchResult';
import type { PluginLike } from './Plugin';
import type { Promisable } from 'type-fest';

type Hook = NonNullable<PluginLike['aroundDispatch']>;
type Mistake = SeedcordErrorArguments<SeedcordErrorCode.CorePluginAroundDispatchNext>[1];

interface HookedPlugin {
    readonly label: string;
    readonly instance: PluginLike;
}

function brokeAroundDispatch(caught: unknown): boolean {
    return (
        isSeedcordError(caught, undefined, SeedcordErrorCode.CorePluginAroundDispatchThrew) ||
        isSeedcordError(caught, undefined, SeedcordErrorCode.CorePluginAroundDispatchNext)
    );
}

// each hook call gets its own instance because the checks count only this hook's calls to next()
class HookCall<Result extends DispatchResult> {
    private calls = 0;
    private settled: PromiseSettledResult<Result> | undefined;

    constructor(
        private readonly label: string,
        private readonly inner: () => Promise<Result>
    ) {}

    public next(): Promise<Result> {
        const running = this.run();
        // node crashes on an unhandled rejection if the hook never awaits this.
        // result() still throws the "didn't wait" error
        running.catch(() => undefined);
        return running;
    }

    public rejectedWith(caught: unknown): boolean {
        return this.settled?.status === 'rejected' && this.settled.reason === caught;
    }

    public result(): Result {
        if (this.calls === 0) throw this.broke('never called next()');
        // run() throws on a second call, but the hook can catch that error and return normally
        if (this.calls > 1) throw this.broke('called next() twice');
        if (!this.settled) throw this.broke("didn't wait for next()");
        if (this.settled.status === 'rejected') throw this.settled.reason;
        return this.settled.value;
    }

    private async run(): Promise<Result> {
        this.calls++;
        if (this.calls > 1) throw this.broke('called next() twice');
        try {
            const value = await this.inner();
            this.settled = { status: 'fulfilled', value };
            return value;
        } catch (reason) {
            this.settled = { status: 'rejected', reason };
            throw reason;
        }
    }

    private broke(mistake: Mistake): SeedcordError {
        return new SeedcordError(SeedcordErrorCode.CorePluginAroundDispatchNext, [this.label, mistake]);
    }
}

function wrapped<Result extends DispatchResult>(
    label: string,
    hook: Hook,
    event: DispatchEvent,
    next: () => Promise<Result>
): () => Promise<Result> {
    return async () => {
        const call = new HookCall(label, next);
        try {
            await hook(event, () => call.next());
        } catch (caught) {
            // a rejection from next() passes through unchanged because an inner plugin or core raised it
            if (call.rejectedWith(caught) || brokeAroundDispatch(caught)) throw caught;
            throw new SeedcordError(SeedcordErrorCode.CorePluginAroundDispatchThrew, [label, asError(caught).message], {
                cause: caught
            });
        }
        return call.result();
    };
}

export interface BrokenHook<Result> {
    // nothing has answered the user when a hook breaks before work starts
    fail(caught: unknown): Promisable<Result>;
    // the dispatch keeps the result of work because its answer is already on the way
    report(caught: unknown): void;
}

export async function runAroundDispatch<Result extends DispatchResult>(
    plugins: readonly HookedPlugin[],
    event: () => DispatchEvent,
    work: () => Promise<Result>,
    broken: BrokenHook<Result>
): Promise<Result> {
    const hooks = plugins.flatMap(({ label, instance }) =>
        instance.aroundDispatch ? [{ label, hook: instance.aroundDispatch.bind(instance) }] : []
    );
    if (hooks.length === 0) return work();
    const built = event();
    let running: Promise<Result> | undefined;
    // a hook can call next() after the chain settled.
    // without this, that call runs the dispatch again after the user already has an answer
    let finished: Promise<Result> | undefined;
    // the first plugin ends up outermost because reduceRight builds the chain from the inside
    const chain = hooks.reduceRight<() => Promise<Result>>(
        (next, { label, hook }) => wrapped(label, hook, built, next),
        () => finished ?? (running = work())
    );
    try {
        finished = Promise.resolve(await chain());
    } catch (caught) {
        if (!brokeAroundDispatch(caught)) throw caught;
        if (running) {
            broken.report(caught);
            finished = running;
        } else {
            finished = Promise.resolve(broken.fail(caught));
        }
    }
    return finished;
}
