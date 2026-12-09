import { SeedcordErrorCode, isSeedcordError } from '@seedcord/errors';
import { SeedcordError, type SeedcordErrorArguments } from '@seedcord/errors/internal';
import { asError } from '@seedcord/utils/internal';

import type { Promisable } from 'type-fest';

type Mistake = SeedcordErrorArguments<SeedcordErrorCode.CorePluginAroundNext>[2];

export type AroundHook<Event, Result> = (event: Event, next: () => Promise<Result>) => Promise<void>;

interface BoundHook<Event, Result> {
    readonly label: string;
    readonly hook: AroundHook<Event, Result>;
}

export interface HookChain<Event, Result> {
    readonly name: string;
    // in attach order. the first plugin's hook runs outermost
    readonly hooks: readonly BoundHook<Event, Result>[];
}

function brokeAround(caught: unknown): boolean {
    return (
        isSeedcordError(caught, undefined, SeedcordErrorCode.CorePluginAroundThrew) ||
        isSeedcordError(caught, undefined, SeedcordErrorCode.CorePluginAroundNext)
    );
}

class HookCall<Result> {
    private calls = 0;
    private settled: PromiseSettledResult<Result> | undefined;

    constructor(
        private readonly name: string,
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
        return new SeedcordError(SeedcordErrorCode.CorePluginAroundNext, [this.label, this.name, mistake]);
    }
}

function wrapped<Event, HookResult, Result extends HookResult>(
    name: string,
    { label, hook }: BoundHook<Event, HookResult>,
    event: Event,
    next: () => Promise<Result>
): () => Promise<Result> {
    return async () => {
        const call = new HookCall(name, label, next);
        try {
            await hook(event, () => call.next());
        } catch (caught) {
            // a rejection from next() passes through unchanged because an inner plugin or core raised it
            if (call.rejectedWith(caught) || brokeAround(caught)) throw caught;
            throw new SeedcordError(SeedcordErrorCode.CorePluginAroundThrew, [label, name, asError(caught).message], {
                cause: caught
            });
        }
        return call.result();
    };
}

export interface BrokenHook<Result> {
    // nothing has run the work when a hook breaks before next()
    fail(caught: unknown): Promisable<Result>;
    // for a hook that broke after the work ran
    report(caught: unknown, hook: string): void;
}

export async function runAround<Event, HookResult, Result extends HookResult>(
    { name, hooks }: HookChain<Event, HookResult>,
    event: () => Event,
    work: () => Promise<Result>,
    broken: BrokenHook<Result>
): Promise<Result> {
    if (hooks.length === 0) return work();
    const built = event();
    let running: Promise<Result> | undefined;
    // a hook can call next() after the chain settled.
    // without this, that call runs the work again after its caller already has the result
    let finished: Promise<Result> | undefined;
    // the first plugin ends up outermost because reduceRight builds the chain from the inside
    const chain = hooks.reduceRight<() => Promise<Result>>(
        (next, hook) => wrapped(name, hook, built, next),
        () => finished ?? (running = work())
    );
    try {
        finished = Promise.resolve(await chain());
    } catch (caught) {
        if (!brokeAround(caught)) throw caught;
        if (running) {
            broken.report(caught, name);
            finished = running;
        } else {
            finished = Promise.resolve(broken.fail(caught));
        }
    }
    return finished;
}
