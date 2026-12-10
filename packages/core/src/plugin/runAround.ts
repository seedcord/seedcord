import { AsyncLocalStorage } from 'node:async_hooks';

import { SeedcordErrorCode, isSeedcordError } from '@seedcord/errors';
import { SeedcordError, type SeedcordErrorArguments } from '@seedcord/errors/internal';
import { asError } from '@seedcord/utils/internal';

import type { AroundHookName } from './AttachedPlugin';
import type { Promisable } from 'type-fest';

export type AroundHook<Event, Result> = (event: Event, next: () => Promise<Result>) => Promise<void>;

interface BoundHook<Event, Result> {
    readonly owner: object;
    readonly label: string;
    readonly hook: AroundHook<Event, Result>;
}

export interface HookChain<Event, Result> {
    readonly name: AroundHookName;
    // AroundHooks keeps these in attach order
    readonly hooks: readonly BoundHook<Event, Result>[];
}

export interface BrokenHook<Result> {
    beforeWork(caught: unknown): Promisable<Result>;
    afterWork(caught: unknown, hook: AroundHookName): void;
}

// the plugins whose hook code is running. a call from that code skips their hooks.
// without the skip, an aroundKv that saves to kv would call itself forever
const runningHooks = new AsyncLocalStorage<ReadonlySet<object>>();
const NO_HOOKS: ReadonlySet<object> = new Set();

class HookCall<Result> {
    private calls = 0;
    private settled: PromiseSettledResult<Result> | undefined;

    constructor(
        private readonly inner: () => Promise<Result>,
        private readonly broke: (
            mistake: SeedcordErrorArguments<SeedcordErrorCode.CorePluginAroundNext>[2]
        ) => SeedcordError
    ) {}

    public next(): Promise<Result> {
        const running = this.run();
        // node crashes on an unhandled rejection if the hook never awaits this.
        // result() still throws the "didn't wait" error
        running.catch(() => undefined);
        return running;
    }

    // the work's own error has to reach the caller unwrapped. when a hook rethrows it from next(),
    // this tells it apart from an error the hook made itself
    public rejectedWith(caught: unknown): boolean {
        return this.settled?.status === 'rejected' && this.settled.reason === caught;
    }

    // otherwise the work would run zero times or twice, or the caller wouldn't get a result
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
}

// runs one call through the hooks and records each error that its own hooks raise.
// the work can start another HookRun, and the caller gets an error from that run unchanged
class HookRun<Event, HookResult, Result extends HookResult> {
    // maps each error to the plugin whose hook broke. that plugin's hooks don't run while seedcord reports it
    private readonly ownErrors = new Map<SeedcordError, object>();
    // set once the work starts. if a hook breaks before that, the call fails. after it, seedcord only reports the hook's error
    private started: Promise<Result> | undefined;
    // an inner hook can still call next() after an outer one made the call fail.
    // the work must not run then because the caller already got its error
    private gaveUp: SeedcordError | undefined;

    constructor(
        private readonly name: AroundHookName,
        private readonly work: () => Promise<Result>
    ) {}

    // event() runs in here so a throw from it rejects the call like any other failure
    public async run(
        hooks: readonly BoundHook<Event, HookResult>[],
        event: () => Event,
        broken: BrokenHook<Result>
    ): Promise<Result> {
        const built = event();
        // the first plugin ends up outermost because reduceRight builds the chain from the inside
        const chain = hooks.reduceRight<() => Promise<Result>>(
            (next, hook) => () => this.wrap(hook, built, next),
            // Promise.try because a work that throws synchronously has still started
            () => (this.gaveUp ? Promise.reject(this.gaveUp) : (this.started = Promise.try(this.work)))
        );
        try {
            return await chain();
        } catch (caught) {
            const own = this.ownErrorOf(caught);
            if (!own) throw caught;
            // otherwise the report's kv or REST call runs the broken hook again. it breaks again and makes another report
            const skipping = (runningHooks.getStore() ?? NO_HOOKS).union(new Set([own.owner]));
            return runningHooks.run(skipping, () => this.handBroken(own.error, broken));
        }
    }

    private async handBroken(caught: SeedcordError, broken: BrokenHook<Result>): Promise<Result> {
        if (!this.started) {
            this.gaveUp = caught;
            return broken.beforeWork(caught);
        }
        broken.afterWork(caught, this.name);
        return this.started;
    }

    private async wrap(
        { owner, label, hook }: BoundHook<Event, HookResult>,
        event: Event,
        next: () => Promise<Result>
    ): Promise<Result> {
        const outer = runningHooks.getStore() ?? NO_HOOKS;
        // next() runs with the outer set because a handler's kv call inside it isn't this hook's own call.
        // that call has to run this plugin's aroundKv like any other
        const call = new HookCall(
            () => runningHooks.run(outer, next),
            (mistake) =>
                this.broke(
                    owner,
                    new SeedcordError(SeedcordErrorCode.CorePluginAroundNext, [label, this.name, mistake])
                )
        );
        try {
            await runningHooks.run(outer.union(new Set([owner])), () => hook(event, () => call.next()));
        } catch (caught) {
            // a rejection from next() passes through unchanged because an inner plugin or core raised it
            if (call.rejectedWith(caught) || this.ownErrorOf(caught)) throw caught;
            throw this.broke(
                owner,
                new SeedcordError(
                    SeedcordErrorCode.CorePluginAroundThrew,
                    [label, this.name, asError(caught).message],
                    {
                        cause: caught
                    }
                )
            );
        }
        return call.result();
    }

    private broke(owner: object, error: SeedcordError): SeedcordError {
        this.ownErrors.set(error, owner);
        return error;
    }

    private ownErrorOf(caught: unknown): { error: SeedcordError; owner: object } | undefined {
        if (!isSeedcordError(caught, 'SeedcordError')) return undefined;
        const owner = this.ownErrors.get(caught);
        return owner && { error: caught, owner };
    }
}

export function runAround<Event, HookResult, Result extends HookResult>(
    { name, hooks }: HookChain<Event, HookResult>,
    event: () => Event,
    work: () => Promise<Result>,
    broken: BrokenHook<Result>
): Promise<Result> {
    // returns early because most bots don't attach a plugin with hooks, and one dispatch can make many kv and REST calls
    if (hooks.length === 0) return work();
    const skipped = runningHooks.getStore() ?? NO_HOOKS;
    const active = skipped.size === 0 ? hooks : hooks.filter(({ owner }) => !skipped.has(owner));
    if (active.length === 0) return work();
    // the event is built only once a hook will read it. a REST event looks up discord.js's route template
    return new HookRun<Event, HookResult, Result>(name, work).run(active, event, broken);
}
