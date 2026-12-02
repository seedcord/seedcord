import { AsyncLocalStorage } from 'node:async_hooks';

import { isSeedcordError, SeedcordErrorCode } from '@seedcord/errors';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import { defineGate } from '#gates/Gate';
import { InteractionRun } from '#src/dispatch/InteractionRun';
import { GatedMetadataKey, InteractionKind } from '#src/metadataKeys';
import { Plugin } from '#src/plugin/Plugin';
import { Silence } from '#stops/Silence';
import { interactionRunConfig } from '#tests/utils/interactionRunConfig';
import { TestPluginHost } from '#tests/utils/TestPluginHost';

import type { GateContextBase } from '#gates/Gate';
import type { CoreBase } from '#interfaces/CoreBase';
import type { DispatchEvent } from '#src/dispatch/DispatchEvent';
import type { DispatchResult } from '#src/dispatch/dispatchResult';
import type { MiddlewareStep } from '#src/dispatch/DispatchRun';
import type { SubscriptionData } from '#subscribers/types/Subscriptions';
import type { Promisable } from 'type-fest';

type Next = () => Promise<DispatchResult>;
type PluginClass = new (host: CoreBase) => Plugin;
type HandlerClass = new () => { execute(): Promisable<void> };
type Middleware = MiddlewareStep<{ execute(): Promisable<void> }>;

const trace = new AsyncLocalStorage<string>();

class Tracing extends Plugin {
    public override async aroundDispatch(event: DispatchEvent, next: Next): Promise<void> {
        await trace.run(`${event.phase} ${event.handler} ${event.dispatch.routeId}`, next);
    }
}

// one log per phase keeps each test's expected list short
function recording(name: string, log: string[], phase: DispatchEvent['phase'] = 'dispatch'): PluginClass {
    return class extends Plugin {
        public override async aroundDispatch(event: DispatchEvent, next: Next): Promise<void> {
            if (event.phase !== phase) {
                await next();
                return;
            }
            log.push(`${name} in`);
            const { outcome } = await next();
            log.push(`${name} out ${outcome}`);
        }
    };
}

class Probe {
    public async execute(): Promise<void> {}
}

class Throws {
    public execute(): Promise<void> {
        throw new Error('handler exploded');
    }
}

function hostWith(plugins: readonly PluginClass[]): TestPluginHost {
    const host = new TestPluginHost();
    plugins.forEach((PluginClass, index) => host.attach(`hook${String(index)}`, PluginClass));
    return host;
}

// the send spy counts the error cards the fault boundary sends
function slashRun(
    host: TestPluginHost,
    Handler: HandlerClass,
    middlewares: readonly Middleware[] = []
): { run: InteractionRun; send: ReturnType<typeof vi.fn> } {
    const send = vi.fn().mockResolvedValue(undefined);
    const config = interactionRunConfig(
        InteractionKind.Slash,
        Handler,
        {
            sender: { send },
            // justified: runInteractionGates reads only dispatch from this context
            gateContext: () => ({ dispatch: config.dispatch }) as GateContextBase,
            handler: () => new Handler(),
            middlewares
        },
        host
    );
    return { run: new InteractionRun(config), send };
}

interface Dispatched {
    readonly outcomes: SubscriptionData<'interactionDispatched'>['outcome'][];
    readonly durations: number[];
    readonly faults: unknown[];
    readonly sends: number;
}

async function dispatchWith(
    plugins: readonly PluginClass[],
    Handler: HandlerClass = Probe,
    middlewares: readonly Middleware[] = []
): Promise<Dispatched> {
    const host = hostWith(plugins);
    const outcomes: Dispatched['outcomes'] = [];
    const durations: number[] = [];
    const faults: unknown[] = [];
    host.bus.on('interactionDispatched', ({ outcome, durationMs }) => {
        outcomes.push(outcome);
        durations.push(durationMs);
    });
    host.bus.on('unknownException', ({ error }) => faults.push(error));
    const { run, send } = slashRun(host, Handler, middlewares);

    await run.run();

    return { outcomes, durations, faults, sends: send.mock.calls.length };
}

describe('aroundDispatch on an interaction', () => {
    it('runs the handler inside the hook', async () => {
        let seen: string | undefined;
        class Reads {
            public execute(): void {
                seen = trace.getStore();
            }
        }

        await dispatchWith([Tracing], Reads);

        expect(seen).toBe('handler Reads slash:probe');
    });

    it('reaches the member builder, middleware, gates, and handler with the value from the outer call', async () => {
        const seen: (string | undefined)[] = [];
        class Traced extends Plugin {
            // the member returns undefined because the plain classes below don't have the field
            public override readonly dispatchMembers = {
                traced: (): void => void seen.push(trace.getStore())
            };

            public override async aroundDispatch(event: DispatchEvent, next: Next): Promise<void> {
                await (event.phase === 'dispatch' ? trace.run('outer', next) : next());
            }
        }
        class Reads {
            public execute(): void {
                seen.push(trace.getStore());
            }
        }
        Reflect.defineMetadata(GatedMetadataKey, [defineGate('Reads', () => void seen.push(trace.getStore()))], Reads);
        const middleware: Middleware = { name: 'ReadsToo', build: () => new Reads() };

        await dispatchWith([Traced], Reads, [middleware]);

        expect(seen).toEqual(['outer', 'outer', 'outer', 'outer']);
    });

    it('gives two overlapping dispatches their own value', async () => {
        const { promise: bothStarted, resolve: start } = Promise.withResolvers<undefined>();
        const seen: (string | undefined)[] = [];
        let running = 0;
        class Waits {
            public async execute(): Promise<void> {
                running++;
                if (running === 2) start(undefined);
                await bothStarted;
                seen.push(trace.getStore());
            }
        }
        class ById extends Plugin {
            public override async aroundDispatch(event: DispatchEvent, next: Next): Promise<void> {
                await trace.run(event.dispatch.id, next);
            }
        }
        const host = hostWith([ById]);

        await Promise.all([slashRun(host, Waits).run.run(), slashRun(host, Waits).run.run()]);

        expect(new Set(seen).size).toBe(2);
    });

    it('calls the hook for each phase inside the call for the whole dispatch', async () => {
        const log: string[] = [];
        class Phases extends Plugin {
            public override async aroundDispatch(event: DispatchEvent, next: Next): Promise<void> {
                log.push(`${event.phase} in`);
                await next();
                log.push(`${event.phase} out`);
            }
        }

        await dispatchWith([Phases]);

        expect(log).toEqual([
            'dispatch in',
            ...['members', 'middleware', 'gates', 'handler'].flatMap((phase) => [`${phase} in`, `${phase} out`]),
            'dispatch out'
        ]);
    });

    it('hands each hook the outcome of its own phase when the handler throws, and the fault boundary still answers', async () => {
        const log: string[] = [];

        const { faults, sends } = await dispatchWith(
            [recording('dispatch', log), recording('gates', log, 'gates'), recording('handler', log, 'handler')],
            Throws
        );

        expect(log).toEqual([
            'dispatch in',
            'gates in',
            'gates out handled',
            'handler in',
            'handler out failed',
            'dispatch out failed'
        ]);
        expect(faults).toEqual([expect.objectContaining({ message: 'handler exploded' })]);
        expect(sends).toBe(1);
    });

    it('nests the hooks in attach order and hands each one the outcome', async () => {
        const log: string[] = [];

        await dispatchWith([recording('first', log), recording('second', log)]);

        expect(log).toEqual(['first in', 'second in', 'second out handled', 'first out handled']);
    });

    it('resolves next() with refused when a gate stops the handler', async () => {
        const log: string[] = [];
        class Gated {
            public async execute(): Promise<void> {}
        }
        const block = defineGate('Block', () => {
            throw new Silence('blocked');
        });
        Reflect.defineMetadata(GatedMetadataKey, [block], Gated);

        await dispatchWith([recording('hook', log)], Gated);

        expect(log).toEqual(['hook in', 'hook out refused']);
    });
});

describe('a hook that breaks', () => {
    it('answers the user and reports failed when the hook throws before next()', async () => {
        class BreaksFirst extends Plugin {
            public override aroundDispatch(): Promise<void> {
                throw new Error('span setup failed');
            }
        }

        const { outcomes, faults, sends } = await dispatchWith([BreaksFirst]);

        expect(outcomes).toEqual(['failed']);
        expect(faults).toEqual([expect.objectContaining({ code: SeedcordErrorCode.CorePluginAroundDispatchThrew })]);
        expect(sends).toBe(1);
    });

    it('stops the dispatch with a fault card when a phase hook throws before next()', async () => {
        const ran: string[] = [];
        class BreaksGates extends Plugin {
            public override async aroundDispatch(event: DispatchEvent, next: Next): Promise<void> {
                if (event.phase === 'gates') throw new Error('gate span failed');
                await next();
            }
        }
        class Runs {
            public execute(): void {
                ran.push('handler');
            }
        }

        const { outcomes, sends } = await dispatchWith([BreaksGates], Runs);

        expect(ran).toEqual([]);
        expect(outcomes).toEqual(['failed']);
        expect(sends).toBe(1);
    });

    it('only reports a hook that throws after next() answered', async () => {
        class ThrowsAfter extends Plugin {
            public override async aroundDispatch(event: DispatchEvent, next: Next): Promise<void> {
                await next();
                if (event.phase === 'dispatch') throw new Error('span end failed');
            }
        }

        const { outcomes, faults, sends } = await dispatchWith([ThrowsAfter]);

        expect(outcomes).toEqual(['handled']);
        expect(faults).toEqual([expect.objectContaining({ code: SeedcordErrorCode.CorePluginAroundDispatchThrew })]);
        expect(sends).toBe(0);
    });

    it.each([
        {
            mistake: 'never calls next()',
            says: 'never called next()',
            hook: async (): Promise<void> => {
                await Promise.resolve();
            }
        },
        {
            mistake: 'calls next() twice',
            says: 'called next() twice',
            hook: async (_event: DispatchEvent, next: Next): Promise<void> => {
                await next();
                await next().catch(() => undefined);
            }
        },
        {
            mistake: "doesn't await next()",
            says: "didn't wait for next()",
            hook: (_event: DispatchEvent, next: Next): Promise<void> => {
                void next();
                return Promise.resolve();
            }
        }
    ])('reports a hook that $mistake', async ({ hook, says }) => {
        class Broken extends Plugin {
            public override aroundDispatch = hook;
        }
        class Slow {
            // execute() awaits a timer so it's still running when the hook returns. result() only reports "didn't wait" in that case
            public async execute(): Promise<void> {
                await new Promise((resolve) => setTimeout(resolve, 0));
            }
        }

        const { faults } = await dispatchWith([Broken], Slow);

        const broke = faults.find((fault) =>
            isSeedcordError(fault, undefined, SeedcordErrorCode.CorePluginAroundDispatchNext)
        );
        expect(broke?.message).toContain(says);
    });

    it('blames the inner plugin when the outer hook rethrows what next() rejected with', async () => {
        class Inner extends Plugin {
            public override aroundDispatch(): Promise<void> {
                throw new Error('inner broke');
            }
        }

        const { faults } = await dispatchWith([Tracing, Inner]);

        // a second wrap by the outer hook would make the cause a seedcord error
        expect(faults).toEqual([expect.objectContaining({ cause: new Error('inner broke') })]);
    });

    it.each([
        {
            mistake: 'calls next() after it returned',
            plugins: [
                class Late extends Plugin {
                    public override aroundDispatch(_event: DispatchEvent, next: Next): Promise<void> {
                        setTimeout(() => void next(), 0);
                        return Promise.resolve();
                    }
                }
            ]
        },
        {
            mistake: "sits inside an outer hook that didn't wait for next()",
            plugins: [
                class Skips extends Plugin {
                    public override aroundDispatch(_event: DispatchEvent, next: Next): Promise<void> {
                        void next();
                        return Promise.resolve();
                    }
                },
                class Slow extends Plugin {
                    public override async aroundDispatch(_event: DispatchEvent, next: Next): Promise<void> {
                        await new Promise((resolve) => setTimeout(resolve, 0));
                        await next();
                    }
                }
            ]
        }
    ])("doesn't run the handler after the error card for a hook that $mistake", async ({ plugins }) => {
        const ran: string[] = [];
        class Runs {
            public execute(): void {
                ran.push('handler');
            }
        }

        const { outcomes, sends } = await dispatchWith(plugins, Runs);
        // the hook's late next() runs first because node runs timers in the order they were set
        await new Promise((resolve) => setTimeout(resolve, 0));

        expect(ran).toEqual([]);
        expect(outcomes).toEqual(['failed']);
        expect(sends).toBe(1);
    });

    it("doesn't leave an unhandled rejection when the outer hook skips awaiting next() and the inner one throws", async () => {
        const unhandled: unknown[] = [];
        const listen = (reason: unknown): void => void unhandled.push(reason);
        process.on('unhandledRejection', listen);
        using _listening = { [Symbol.dispose]: () => process.off('unhandledRejection', listen) };
        class Skips extends Plugin {
            public override aroundDispatch(_event: DispatchEvent, next: Next): Promise<void> {
                void next();
                return Promise.resolve();
            }
        }
        class Inner extends Plugin {
            public override aroundDispatch(): Promise<void> {
                throw new Error('inner broke');
            }
        }

        await dispatchWith([Skips, Inner]);
        // node reports an unhandled rejection after the microtask queue drains
        await new Promise((resolve) => setTimeout(resolve, 0));

        expect(unhandled).toEqual([]);
    });
});

describe('the time core measures', () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    it("leaves the outer hook's own time out of durationMs", async () => {
        vi.useFakeTimers({ toFake: ['performance'] });
        class Slow extends Plugin {
            public override async aroundDispatch(event: DispatchEvent, next: Next): Promise<void> {
                if (event.phase === 'dispatch') vi.advanceTimersByTime(1000);
                await next();
                if (event.phase === 'dispatch') vi.advanceTimersByTime(1000);
            }
        }
        class Takes250 {
            public execute(): void {
                vi.advanceTimersByTime(250);
            }
        }

        const { durations } = await dispatchWith([Slow], Takes250);

        expect(durations).toEqual([250]);
    });
});
