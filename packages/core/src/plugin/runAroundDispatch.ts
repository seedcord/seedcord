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

type Settled<Result> = { readonly result: Result } | { readonly rejected: unknown };

function brokeAroundDispatch(caught: unknown): boolean {
    return (
        isSeedcordError(caught, undefined, SeedcordErrorCode.CorePluginAroundDispatchThrew) ||
        isSeedcordError(caught, undefined, SeedcordErrorCode.CorePluginAroundDispatchNext)
    );
}

function wrapped<Result extends DispatchResult>(
    label: string,
    hook: Hook,
    event: DispatchEvent,
    next: () => Promise<Result>
): () => Promise<Result> {
    const broke = (mistake: Mistake): SeedcordError =>
        new SeedcordError(SeedcordErrorCode.CorePluginAroundDispatchNext, [label, mistake]);

    return async () => {
        let calls = 0;
        let settled: Settled<Result> | undefined;
        const run = async (): Promise<Result> => {
            calls++;
            if (calls > 1) throw broke('called next() twice');
            try {
                const result = await next();
                settled = { result };
                return result;
            } catch (rejected) {
                settled = { rejected };
                throw rejected;
            }
        };
        const once = (): Promise<Result> => {
            const running = run();
            // node crashes on an unhandled rejection if the hook never awaits this. the checks below still report the hook
            running.catch(() => undefined);
            return running;
        };

        try {
            await hook(event, once);
        } catch (caught) {
            // a rejection from next() passes through unchanged because an inner plugin or core raised it
            if ((settled && 'rejected' in settled && settled.rejected === caught) || brokeAroundDispatch(caught)) {
                throw caught;
            }
            throw new SeedcordError(SeedcordErrorCode.CorePluginAroundDispatchThrew, [label, asError(caught).message], {
                cause: caught
            });
        }

        if (calls === 0) throw broke('never called next()');
        // the throw inside once() doesn't stop a hook that catches it
        if (calls > 1) throw broke('called next() twice');
        if (!settled) throw broke("didn't wait for next()");
        if ('rejected' in settled) throw settled.rejected;
        return settled.result;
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
    const ran: { running?: Promise<Result> } = {};
    // the first plugin ends up outermost because reduceRight builds the chain from the inside
    const chain = hooks.reduceRight<() => Promise<Result>>(
        (next, { label, hook }) => wrapped(label, hook, built, next),
        () => (ran.running = work())
    );
    try {
        return await chain();
    } catch (caught) {
        if (!brokeAroundDispatch(caught)) throw caught;
        if (!ran.running) return broken.fail(caught);
        broken.report(caught);
        return ran.running;
    }
}
