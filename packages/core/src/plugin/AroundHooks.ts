import { runAround } from './runAround';

import type { DispatchEvent } from '#src/dispatch/DispatchEvent';
import type { DispatchResult } from '#src/dispatch/dispatchResult';
import type { KvEvent } from '#src/kv/KvEvent';
import type { RestEvent } from '#src/rest/RestEvent';
import type { PluginLike } from './Plugin';
import type { AroundHook, BrokenHook, HookChain } from './runAround';
import type { ResponseLike } from '@discordjs/rest';

interface LabelledPlugin {
    readonly label: string;
    readonly instance: PluginLike;
}

type ChainFor<Hook> = Hook extends AroundHook<infer Event, infer Result> ? HookChain<Event, Result> : never;

interface Chains {
    readonly aroundDispatch: ChainFor<PluginLike['aroundDispatch']>;
    readonly aroundRest: ChainFor<PluginLike['aroundRest']>;
    readonly aroundKv: ChainFor<PluginLike['aroundKv']>;
}

function chain<Event, Result>(
    name: string,
    plugins: readonly LabelledPlugin[],
    hookOf: (plugin: PluginLike) => AroundHook<Event, Result> | undefined
): HookChain<Event, Result> {
    const hooks = plugins.flatMap(({ label, instance }) => {
        const hook = hookOf(instance);
        return hook ? [{ label, hook }] : [];
    });
    return { name, hooks };
}

// built once per change to the attached plugins because kv and REST calls run these several times per dispatch
export class AroundHooks {
    private constructor(private readonly chains: Chains) {}

    public static of(plugins: readonly LabelledPlugin[]): AroundHooks {
        return new AroundHooks({
            aroundDispatch: chain('aroundDispatch', plugins, (plugin) => plugin.aroundDispatch?.bind(plugin)),
            aroundRest: chain('aroundRest', plugins, (plugin) => plugin.aroundRest?.bind(plugin)),
            aroundKv: chain('aroundKv', plugins, (plugin) => plugin.aroundKv?.bind(plugin))
        });
    }

    public dispatch<Result extends DispatchResult>(
        event: () => DispatchEvent,
        work: () => Promise<Result>,
        broken: BrokenHook<Result>
    ): Promise<Result> {
        return runAround(this.chains.aroundDispatch, event, work, broken);
    }

    public rest(
        event: () => RestEvent,
        work: () => Promise<ResponseLike>,
        broken: BrokenHook<ResponseLike>
    ): Promise<ResponseLike> {
        return runAround(this.chains.aroundRest, event, work, broken);
    }

    public kv<Result>(event: () => KvEvent, work: () => Promise<Result>, broken: BrokenHook<Result>): Promise<Result> {
        return runAround(this.chains.aroundKv, event, work, broken);
    }
}
