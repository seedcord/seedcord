import { runAround } from './runAround';

import type { DispatchEvent } from '#src/dispatch/DispatchEvent';
import type { DispatchResult } from '#src/dispatch/dispatchResult';
import type { KvEvent } from '#src/kv/KvEvent';
import type { RequestEvent } from '#src/RequestEvent';
import type { RestEvent } from '#src/rest/RestEvent';
import type { PluginLike } from './Plugin';
import type { AroundHook, BrokenHook, HookChain } from './runAround';
import type { WorkEvent } from './WorkEvent';
import type { ResponseLike } from '@discordjs/rest';

interface LabelledPlugin {
    readonly label: string;
    readonly instance: PluginLike;
}

export type ReportBrokenHook = BrokenHook<never>['report'];

type ChainFor<Hook> = Hook extends AroundHook<infer Event, infer Result> ? HookChain<Event, Result> : never;

interface Chains {
    readonly aroundDispatch: ChainFor<PluginLike['aroundDispatch']>;
    readonly aroundRequest: ChainFor<PluginLike['aroundRequest']>;
    readonly aroundRest: ChainFor<PluginLike['aroundRest']>;
    readonly aroundKv: ChainFor<PluginLike['aroundKv']>;
    readonly aroundWork: ChainFor<PluginLike['aroundWork']>;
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
    // a request, a REST call, or a kv call rejects if its hook breaks before next()
    private readonly closed: BrokenHook<never>;

    private constructor(
        private readonly chains: Chains,
        report: ReportBrokenHook
    ) {
        this.closed = {
            fail: (caught) => {
                throw caught;
            },
            report
        };
    }

    public static of(plugins: readonly LabelledPlugin[], report: ReportBrokenHook): AroundHooks {
        const chains: Chains = {
            aroundDispatch: chain('aroundDispatch', plugins, (plugin) => plugin.aroundDispatch?.bind(plugin)),
            aroundRequest: chain('aroundRequest', plugins, (plugin) => plugin.aroundRequest?.bind(plugin)),
            aroundRest: chain('aroundRest', plugins, (plugin) => plugin.aroundRest?.bind(plugin)),
            aroundKv: chain('aroundKv', plugins, (plugin) => plugin.aroundKv?.bind(plugin)),
            aroundWork: chain('aroundWork', plugins, (plugin) => plugin.aroundWork?.bind(plugin))
        };
        return new AroundHooks(chains, report);
    }

    // the dispatcher passes its own broken hook because it answers the user with an error card when aroundDispatch breaks
    public dispatch<Result extends DispatchResult>(
        event: () => DispatchEvent,
        work: () => Promise<Result>,
        broken: BrokenHook<Result>
    ): Promise<Result> {
        return runAround(this.chains.aroundDispatch, event, work, broken);
    }

    public request(event: () => RequestEvent, work: () => Promise<Response>): Promise<Response> {
        return runAround(this.chains.aroundRequest, event, work, this.closed);
    }

    public rest(event: () => RestEvent, work: () => Promise<ResponseLike>): Promise<ResponseLike> {
        return runAround(this.chains.aroundRest, event, work, this.closed);
    }

    public kv<Result>(event: () => KvEvent, work: () => Promise<Result>): Promise<Result> {
        return runAround(this.chains.aroundKv, event, work, this.closed);
    }

    public work<Result>(event: () => WorkEvent, work: () => Promise<Result>): Promise<Result> {
        return runAround(this.chains.aroundWork, event, work, this.closed);
    }
}
