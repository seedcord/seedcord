import { SeedcordErrorCode, isSeedcordError } from '@seedcord/errors';
import { SeedcordError, type SeedcordErrorArguments } from '@seedcord/errors/internal';
import { asError } from '@seedcord/utils/internal';

import type { DispatchEvent } from '#src/dispatch/DispatchEvent';
import type { DispatchResult } from '#src/dispatch/dispatchResult';
import type { PluginLike } from './Plugin';

type Next = () => Promise<DispatchResult>;
type Hook = NonNullable<PluginLike['aroundDispatch']>;
type Mistake = SeedcordErrorArguments<SeedcordErrorCode.CorePluginAroundDispatchNext>[1];

interface HookedPlugin {
    readonly label: string;
    readonly instance: PluginLike;
}

type Settled = { readonly result: DispatchResult } | { readonly rejected: unknown };

export function brokeAroundDispatch(caught: unknown): boolean {
    return (
        isSeedcordError(caught, undefined, SeedcordErrorCode.CorePluginAroundDispatchThrew) ||
        isSeedcordError(caught, undefined, SeedcordErrorCode.CorePluginAroundDispatchNext)
    );
}

function wrapped(label: string, hook: Hook, event: DispatchEvent, next: Next): Next {
    const broke = (mistake: Mistake): SeedcordError =>
        new SeedcordError(SeedcordErrorCode.CorePluginAroundDispatchNext, [label, mistake]);

    return async () => {
        let calls = 0;
        let settled: Settled | undefined;
        const once: Next = async () => {
            calls++;
            if (calls > 1) throw broke('called twice');
            try {
                const result = await next();
                settled = { result };
                return result;
            } catch (rejected) {
                settled = { rejected };
                throw rejected;
            }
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

        if (calls === 0) throw broke('never called');
        // the throw inside once() doesn't stop a hook that catches it
        if (calls > 1) throw broke('called twice');
        if (!settled) throw broke("didn't wait for");
        if ('rejected' in settled) throw settled.rejected;
        return settled.result;
    };
}

// the first plugin ends up outermost because reduceRight builds the chain from the inside
export function runAroundDispatch(
    plugins: readonly HookedPlugin[],
    event: () => DispatchEvent,
    work: Next
): Promise<DispatchResult> {
    const hooks = plugins.flatMap(({ label, instance }) =>
        instance.aroundDispatch ? [{ label, hook: instance.aroundDispatch.bind(instance) }] : []
    );
    if (hooks.length === 0) return work();
    const built = event();
    return hooks.reduceRight<Next>((next, { label, hook }) => wrapped(label, hook, built, next), work)();
}
