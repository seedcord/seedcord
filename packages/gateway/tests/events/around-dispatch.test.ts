import { AsyncLocalStorage } from 'node:async_hooks';

import { SeedcordErrorCode } from '@seedcord/errors';
import { afterEach, beforeEach, describe, expect, vi } from 'vite-plus/test';

import { Plugin } from '#src/Plugin';
import { fireCalls, withBoot } from '#tests/utils/eventBoot';
import { seedcordPath } from '#tests/utils/source-path';

import type { Seedcord } from '#src/Seedcord';
import type { DispatchResult, SubscriptionData } from '@seedcord/core';
import type { DispatchEvent } from '@seedcord/core/plugin';

interface Published {
    readonly faults: SubscriptionData<'unknownException'>[];
    readonly dispatched: SubscriptionData<'eventDispatched'>[];
}

function listen(bot: Seedcord): Published {
    const published: Published = { faults: [], dispatched: [] };
    bot.bus.on('unknownException', (data) => published.faults.push(data));
    bot.bus.on('eventDispatched', (data) => published.dispatched.push(data));
    return published;
}

describe('aroundDispatch on a gateway event', () => {
    beforeEach(() => {
        (globalThis as { fireCalls?: string[] }).fireCalls = [];
    });

    afterEach(() => {
        vi.clearAllMocks();
    });

    withBoot(
        "calls aroundDispatch for the event, its members and middleware, and each handler's gates and execute()",
        async ({ boot }) => {
            const trace = new AsyncLocalStorage<string>();
            Object.assign(globalThis, { trace });
            using _trace = { [Symbol.dispose]: () => Reflect.deleteProperty(globalThis, 'trace') };
            const calls: string[] = [];
            class Tracing extends Plugin {
                public override async aroundDispatch(
                    event: DispatchEvent,
                    next: () => Promise<DispatchResult>
                ): Promise<void> {
                    const call = `${event.phase}:${String(event.handler)}`;
                    calls.push(call);
                    const { outcome } = await trace.run(call, next);
                    calls.push(`${call} ${outcome}`);
                }
            }
            const events = await boot(
                `
            import { EventHandler, RegisterEvent } from '${seedcordPath}';
            import { Events } from 'discord.js';

            @RegisterEvent(['messageCreate'])
            export class Greets extends EventHandler<Events.MessageCreate> {
                public async execute() {
                    globalThis.fireCalls.push(globalThis.trace.getStore());
                }
            }

            @RegisterEvent(['messageCreate'])
            export class Fails extends EventHandler<Events.MessageCreate> {
                public async execute() {
                    throw new Error('handler exploded');
                }
            }
            `,
                undefined,
                (bot) => bot.attach('tracing', Tracing)
            );

            await events.processEvent('messageCreate', [{ reply: vi.fn() }]);

            const before = [
                'dispatch:null',
                'members:null',
                'members:null handled',
                'middleware:null',
                'middleware:null handled'
            ];
            const ofHandler = (name: string): string[] => calls.filter((call) => call.includes(`:${name}`));
            expect(fireCalls()).toEqual(['handler:Greets']);
            expect(calls.slice(0, before.length)).toEqual(before);
            expect(ofHandler('Greets')).toEqual([
                'gates:Greets',
                'gates:Greets handled',
                'handler:Greets',
                'handler:Greets handled'
            ]);
            expect(ofHandler('Fails')).toEqual([
                'gates:Fails',
                'gates:Fails handled',
                'handler:Fails',
                'handler:Fails failed'
            ]);
            const handlerCalls = ofHandler('Greets').length + ofHandler('Fails').length;
            expect(calls).toHaveLength(before.length + handlerCalls + 1);
            expect(calls.at(-1)).toBe('dispatch:null handled');
        }
    );

    withBoot(
        "blames the hook, keeps the other handlers running, and blames a handler's own throw on the handler",
        async ({ boot }) => {
            let published: Published | undefined;
            class BreaksOne extends Plugin {
                public override async aroundDispatch(
                    event: DispatchEvent,
                    next: () => Promise<DispatchResult>
                ): Promise<void> {
                    if (event.handler === 'Skipped') throw new Error('span setup failed');
                    await next();
                }
            }
            const events = await boot(
                `
            import { EventHandler, RegisterEvent } from '${seedcordPath}';
            import { Events } from 'discord.js';

            @RegisterEvent(['messageCreate'])
            export class Greets extends EventHandler<Events.MessageCreate> {
                public async execute() {
                    globalThis.fireCalls.push('Greets');
                }
            }

            @RegisterEvent(['messageCreate'])
            export class Skipped extends EventHandler<Events.MessageCreate> {
                public async execute() {
                    globalThis.fireCalls.push('Skipped');
                }
            }

            @RegisterEvent(['messageCreate'])
            export class Throws extends EventHandler<Events.MessageCreate> {
                public async execute() {
                    throw new Error('handler exploded');
                }
            }
            `,
                undefined,
                (bot) => {
                    published = listen(bot);
                    bot.attach('breaksOne', BreaksOne);
                }
            );

            await events.processEvent('messageCreate', [{ reply: vi.fn() }]);

            expect(fireCalls()).toEqual(['Greets']);
            expect(published?.faults.map(({ origin }) => origin)).toEqual([
                'event:messageCreate:aroundDispatch',
                'event:messageCreate:Throws'
            ]);
            expect(published?.dispatched).toMatchObject([
                {
                    outcome: 'handled',
                    handlers: [
                        { handler: 'Greets', outcome: 'handled' },
                        { handler: 'Skipped', outcome: 'failed' },
                        { handler: 'Throws', outcome: 'failed' }
                    ]
                }
            ]);
        }
    );

    withBoot.for(['dispatch', 'middleware'] as const)(
        'stops the event and reports a hook that throws before next() on the %s call',
        async (phase, { boot }) => {
            let published: Published | undefined;
            class Broken extends Plugin {
                public override async aroundDispatch(
                    event: DispatchEvent,
                    next: () => Promise<DispatchResult>
                ): Promise<void> {
                    if (event.phase === phase) throw new Error('span setup failed');
                    await next();
                }
            }
            const events = await boot(
                `
            import { EventHandler, RegisterEvent } from '${seedcordPath}';
            import { Events } from 'discord.js';

            @RegisterEvent(['messageCreate'])
            export class Greets extends EventHandler<Events.MessageCreate> {
                public async execute() {
                    globalThis.fireCalls.push('handler');
                }
            }
            `,
                undefined,
                (bot) => {
                    published = listen(bot);
                    bot.attach('broken', Broken);
                }
            );

            await events.processEvent('messageCreate', [{ reply: vi.fn() }]);

            expect(fireCalls()).toEqual([]);
            expect(published?.faults).toMatchObject([
                {
                    origin: 'event:messageCreate:aroundDispatch',
                    error: { code: SeedcordErrorCode.CorePluginAroundThrew }
                }
            ]);
            expect(published?.dispatched).toMatchObject([{ outcome: 'failed' }]);
        }
    );
});
