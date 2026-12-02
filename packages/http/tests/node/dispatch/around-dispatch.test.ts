import 'reflect-metadata';

import { AsyncLocalStorage } from 'node:async_hooks';

import { defineGate, InteractionKind, RegisterInteractionMiddleware, Silence } from '@seedcord/core';
import { GatedMetadataKey } from '@seedcord/core/internal';
import { isSeedcordError, SeedcordErrorCode } from '@seedcord/errors';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { InteractionMiddleware } from '#handlers/interaction/InteractionMiddleware';
import { SlashHandler } from '#handlers/interaction/SlashHandler';
import { Plugin } from '#src/Plugin';
import { restClients } from '#tests/helpers/restClients';

import { capturingCtx, readyEngine, routedHandler, signedRequest, slashPayload } from './harness';

import type { HandlerConstructor, InteractionMiddlewareConstructor } from '#handlers/constructors';
import type { CoreBase, DispatchEvent, DispatchResult, SubscriptionData } from '@seedcord/core';

type Next = () => Promise<DispatchResult>;

const trace = new AsyncLocalStorage<string>();

class Tracing extends Plugin {
    public override async aroundDispatch(event: DispatchEvent, next: Next): Promise<void> {
        await trace.run(`${event.phase} ${event.handler} ${event.dispatch.routeId}`, next);
    }
}

type PluginClass = new (host: CoreBase) => Plugin;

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

// a fresh class per test because the route decorator rejects a second route on one class
function replies(): HandlerConstructor {
    return class Replies extends SlashHandler<never> {
        async execute(): Promise<void> {
            await this.reply('ok');
        }
    };
}

interface Dispatched {
    readonly outcomes: SubscriptionData<'interactionDispatched'>['outcome'][];
    readonly durations: number[];
    readonly faults: unknown[];
    readonly posts: number;
}

async function dispatchWith(
    plugins: readonly PluginClass[],
    handler: HandlerConstructor = replies(),
    middleware: readonly InteractionMiddlewareConstructor[] = []
): Promise<Dispatched> {
    const outcomes: Dispatched['outcomes'] = [];
    const durations: number[] = [];
    const faults: unknown[] = [];
    using engine = await readyEngine(
        { ...routedHandler(InteractionKind.Slash, 'probe', handler), middleware },
        {
            attach: (bot) => {
                plugins.forEach((PluginClass, index) => bot.attach(`hook${String(index)}`, PluginClass));
                bot.bus.on('interactionDispatched', ({ outcome, durationMs }) => {
                    outcomes.push(outcome);
                    durations.push(durationMs);
                });
                bot.bus.on('unknownException', ({ error }) => faults.push(error));
            }
        }
    );
    const ctx = capturingCtx();
    await engine.handle(await signedRequest(engine.signer, slashPayload('probe')), ctx);
    await ctx.settled();
    return { outcomes, durations, faults, posts: restClients()[0]?.post.mock.calls.length ?? 0 };
}

beforeEach(() => {
    restClients().length = 0;
});

describe('aroundDispatch on http', () => {
    it('runs the handler inside the hook', async () => {
        let seen: string | undefined;
        class Probe extends SlashHandler<never> {
            async execute(): Promise<void> {
                seen = trace.getStore();
                await this.reply('ok');
            }
        }

        await dispatchWith([Tracing], Probe);

        expect(seen).toBe('handler Probe slash:probe');
    });

    it('reaches the member builder, middleware, gates, and handler with the value from the outer call', async () => {
        const seen: (string | undefined)[] = [];
        class Traced extends Plugin {
            public override readonly dispatchMembers = { traced: () => seen.push(trace.getStore()) };

            public override async aroundDispatch(event: DispatchEvent, next: Next): Promise<void> {
                await (event.phase === 'dispatch' ? trace.run('outer', next) : next());
            }
        }
        @RegisterInteractionMiddleware()
        class Reads extends InteractionMiddleware {
            public execute(): void {
                seen.push(trace.getStore());
            }
        }
        class Probe extends SlashHandler<never> {
            async execute(): Promise<void> {
                seen.push(trace.getStore());
                await this.reply('ok');
            }
        }
        Reflect.defineMetadata(GatedMetadataKey, [defineGate('Reads', () => void seen.push(trace.getStore()))], Probe);

        await dispatchWith([Traced], Probe, [Reads]);

        expect(seen).toEqual(['outer', 'outer', 'outer', 'outer']);
    });

    it('gives two overlapping dispatches their own value', async () => {
        const { promise: bothStarted, resolve: start } = Promise.withResolvers<undefined>();
        const seen: (string | undefined)[] = [];
        let running = 0;
        class Waits extends SlashHandler<never> {
            async execute(): Promise<void> {
                running++;
                if (running === 2) start(undefined);
                await bothStarted;
                seen.push(trace.getStore());
                await this.reply('ok');
            }
        }
        class ByUser extends Plugin {
            public override async aroundDispatch(event: DispatchEvent, next: Next): Promise<void> {
                await trace.run(event.dispatch.id, next);
            }
        }
        using engine = await readyEngine(routedHandler(InteractionKind.Slash, 'probe', Waits), {
            attach: (bot) => bot.attach('byUser', ByUser)
        });
        const ctx = capturingCtx();

        await engine.handle(await signedRequest(engine.signer, slashPayload('probe')), ctx);
        await engine.handle(await signedRequest(engine.signer, { ...slashPayload('probe'), id: 'int-2' }), ctx);
        await ctx.settled();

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
        class Throws extends SlashHandler<never> {
            execute(): Promise<void> {
                throw new Error('handler exploded');
            }
        }

        const { faults, posts } = await dispatchWith(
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
        expect(posts).toBe(1);
    });

    it('nests the hooks in attach order and hands each one the outcome', async () => {
        const log: string[] = [];

        await dispatchWith([recording('first', log), recording('second', log)]);

        expect(log).toEqual(['first in', 'second in', 'second out handled', 'first out handled']);
    });

    it('resolves next() with refused when a gate stops the handler', async () => {
        const log: string[] = [];
        class Gated extends SlashHandler<never> {
            async execute(): Promise<void> {
                await this.reply('ok');
            }
        }
        Reflect.defineMetadata(
            GatedMetadataKey,
            [
                defineGate('Block', () => {
                    throw new Silence('blocked');
                })
            ],
            Gated
        );

        await dispatchWith([recording('hook', log)], Gated);

        expect(log).toEqual(['hook in', 'hook out refused']);
    });
});

describe('a hook that breaks', () => {
    it('answers the user and reports failed when the hook throws before next()', async () => {
        class Throws extends Plugin {
            public override aroundDispatch(): Promise<void> {
                throw new Error('span setup failed');
            }
        }

        const { outcomes, faults, posts } = await dispatchWith([Throws]);

        expect(outcomes).toEqual(['failed']);
        expect(faults).toEqual([expect.objectContaining({ code: SeedcordErrorCode.CorePluginAroundDispatchThrew })]);
        expect(posts).toBe(1);
    });

    it('stops the dispatch with a fault card when a phase hook throws before next()', async () => {
        const ran: string[] = [];
        class BreaksGates extends Plugin {
            public override async aroundDispatch(event: DispatchEvent, next: Next): Promise<void> {
                if (event.phase === 'gates') throw new Error('gate span failed');
                await next();
            }
        }
        class Probe extends SlashHandler<never> {
            async execute(): Promise<void> {
                ran.push('handler');
                await this.reply('ok');
            }
        }

        const { outcomes, posts } = await dispatchWith([BreaksGates], Probe);

        expect(ran).toEqual([]);
        expect(outcomes).toEqual(['failed']);
        expect(posts).toBe(1);
    });

    it('only reports a hook that throws after next() answered', async () => {
        class ThrowsAfter extends Plugin {
            public override async aroundDispatch(event: DispatchEvent, next: Next): Promise<void> {
                await next();
                if (event.phase === 'dispatch') throw new Error('span end failed');
            }
        }

        const { outcomes, faults, posts } = await dispatchWith([ThrowsAfter]);

        expect(outcomes).toEqual(['handled']);
        expect(faults).toEqual([expect.objectContaining({ code: SeedcordErrorCode.CorePluginAroundDispatchThrew })]);
        expect(posts).toBe(1);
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

        const { faults } = await dispatchWith([Broken]);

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
        class Takes250 extends SlashHandler<never> {
            async execute(): Promise<void> {
                vi.advanceTimersByTime(250);
                await this.reply('ok');
            }
        }

        const { durations } = await dispatchWith([Slow], Takes250);

        expect(durations).toEqual([250]);
    });
});
