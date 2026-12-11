import { REST } from '@discordjs/rest';
import { InteractionKind } from '@seedcord/core';
import {
    DispatchContext,
    InteractionRun,
    RegisterDefaults,
    requestScope,
    wrapRestCalls
} from '@seedcord/core/internal';
import { PluginHost } from '@seedcord/core/plugin';
import { Logger } from '@seedcord/logger';
import { HostPlugins, HostReader } from '@seedcord/types/internal';
import { HttpStatus } from '@seedcord/utils/internal/http';

import { traceMember } from '#src/dispatch/record';

import type { CoreBase, GateContextBase } from '@seedcord/core';
import type { AnyInteractionReader } from '@seedcord/core/internal';
import type { RequestEvent } from '@seedcord/core/plugin';

type Transport = CoreBase['transport'];
type Runtime = CoreBase['runtime'];

const SHARD_ID = 3;

const GATEWAY_CLIENT = {
    ws: { ping: 42, status: 0, shards: new Map([[SHARD_ID, { ping: 40, status: 0 }]]) }
};

export class TestHost<TransportT extends Transport = Transport, RuntimeT extends Runtime = Runtime> extends PluginHost<
    TransportT,
    RuntimeT
> {
    // justified: nothing under test reads the config
    public readonly config = {} as CoreBase['config'];
    public readonly rest: REST;
    public readonly applicationId = 'app';
    public readonly url = new URL('https://bot.test/');
    // justified: nothing under test reads an interaction
    public readonly [HostReader] = {} as AnyInteractionReader;
    public readonly bot = { client: GATEWAY_CLIENT };

    constructor(transport: TransportT, runtime: RuntimeT, api: string) {
        PluginHost.release();
        super(transport, runtime, undefined);
        // each transport wraps its REST client the same way
        this.rest = wrapRestCalls(this, new REST({ api, retries: 0 }).setToken('test-token'));
        // each transport's subscriber loader calls this at startup
        this.bus[RegisterDefaults]();
    }
}

export interface DispatchSpec {
    readonly kind?: InteractionKind;
    readonly route?: string;
    /** The handler class's name, which the spans record. */
    readonly handler?: string;
    /** The handler's `execute()`. */
    readonly execute?: () => Promise<void>;
}

const ORIGIN = { userId: '1', guildId: null, channelId: null, userLocale: null, guildLocale: null };

/** Runs an interaction through core's own dispatch, with a handler that runs `execute`. */
export function dispatcherFor(host: CoreBase): (spec?: DispatchSpec) => Promise<DispatchContext> {
    return async ({
        kind = InteractionKind.Slash,
        route = 'ping',
        handler = 'Ping',
        execute = () => Promise.resolve()
    } = {}) => {
        const dispatch = new DispatchContext(kind, route);
        // the spans record the class's name
        const Handler = Object.defineProperty(
            class {
                // BaseHandler copies each plugin's dispatch members onto a real handler, and core checks that it kept them
                public trace = traceMember;
                public execute = execute;
            },
            'name',
            { value: handler }
        );
        const build = (): InstanceType<typeof Handler> => new Handler();
        await new InteractionRun({
            core: host,
            dispatch,
            origin: ORIGIN,
            logger: new Logger('Test'),
            HandlerCtor: Handler,
            // core reads a queue time of 0 from an id that isn't a snowflake. with an old snowflake, core logs the slow-reply warning after 1ms
            interactionId: 'i1',
            customId: null,
            target:
                kind === InteractionKind.Autocomplete
                    ? { responder: { clear: () => Promise.resolve() }, handler: build }
                    : {
                          sender: { send: () => Promise.resolve() },
                          // justified: runInteractionGates reads only dispatch from this context, and the handler doesn't declare gates
                          gateContext: () => ({ dispatch }) as GateContextBase,
                          handler: build,
                          middlewares: []
                      },
            faultDetails: () => ({
                origin: dispatch.routeId,
                source: null,
                guild: undefined,
                user: undefined,
                metadata: {}
            })
        }).run();
        return dispatch;
    };
}

type DiscordPost = NonNullable<RequestEvent['discord']>;

const ANSWERS = {
    interaction: HttpStatus.Accepted,
    webhookEvent: HttpStatus.NoContent
} satisfies Record<DiscordPost, number>;

// a dispatch in run() nests under the request span because that span only exists inside the hook
export async function discordPost(host: CoreBase, discord: DiscordPost, run: () => Promise<unknown>): Promise<void> {
    await host[HostPlugins].around.request(
        () => ({ request: new Request('https://bot.test/', { method: 'POST' }), discord }),
        async () => {
            await run();
            return new Response(null, { status: ANSWERS[discord] });
        }
    );
}

// a Worker gets each interaction as a request. workerd keeps it open until every promise passed to waitUntil settles
export async function edgeRequest(host: CoreBase, handler: () => void = () => undefined): Promise<void> {
    const kept: Promise<unknown>[] = [];
    await requestScope.run({ waitUntil: (work) => kept.push(work) }, () =>
        discordPost(host, 'interaction', () => dispatcherFor(host)({ execute: () => Promise.resolve(handler()) }))
    );
    // loops because a kept promise can pass more work to waitUntil before it settles
    while (kept.length > 0) await Promise.all(kept.splice(0));
}
