import { REST } from '@discordjs/rest';
import {
    BuilderComponent,
    Commands,
    ContextMenus,
    InteractionKind,
    MemoryDriver,
    RegisterCommand,
    StartupPhase,
    Subscribe,
    Subscriber,
    waitUntil
} from '@seedcord/core';
import { BAKED_IDS_KEY, IDS_FROM_DISCORD, PublishDefault, storeInteractionRoute } from '@seedcord/core/internal';
import { Plugin } from '@seedcord/core/plugin';
import { SeedcordErrorCode } from '@seedcord/errors';
import { Logger, LoggerChannelRegistry } from '@seedcord/logger';
import { captureLogs } from '@seedcord/logger/internal';
import { HttpStatus } from '@seedcord/utils/internal/http';
import { ApplicationCommandType } from 'discord-api-types/v10';
import { Envapter, PortableSource } from 'envapt';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import { SlashHandler } from '#handlers/interaction/SlashHandler';
import { Seedcord } from '#src/edge/Seedcord';
import { Emojis } from '#src/emojis/EmojiInjector';
import { registerBakedIds } from '#tests/helpers/bakedIds';
import { BUILT_ROOT, registerBuiltFiles } from '#tests/helpers/builtFiles';
import { signedRequest } from '#tests/helpers/ed25519';
import { EdgeBot, edgeConfig, signedEnv } from '#tests/helpers/edgeBot';
import { APP_ID } from '#tests/helpers/fixtures';
import { capturingCtx, slashPayload } from '#tests/helpers/interactions';

import type { CapturedCtx } from '#tests/helpers/interactions';
import type { InternalRequest } from '@discordjs/rest';
import type { CommandInfo, ContextMenuInfo, CoreBase, ResolvedEmoji } from '@seedcord/core';
import type { KvDriver } from '@seedcord/types';

// justified: the generated registries are empty in tests
const commands = Commands as Record<string, CommandInfo>;
const userMenus = ContextMenus.user as Record<string, ContextMenuInfo>;
const emojis = Emojis as Record<string, ResolvedEmoji>;

const ping = '{"type":1}';
// a type resolve() does not recognize. the engine still publishes anyInteraction for it
const unrouted = '{"type":99}';

class Late extends Plugin {}

class ServerOnly extends Plugin<{ runtime: 'server' }> {
    constructor(host: CoreBase) {
        super(host, { runtime: 'server' });
    }
}

function settledWithin(ctx: CapturedCtx): Promise<string> {
    const stillWaiting = new Promise<string>((resolve) => setTimeout(() => resolve('still waiting'), 0));
    return Promise.race([ctx.settled().then(() => 'finished'), stillWaiting]);
}

describe('the edge Seedcord', () => {
    it('fills Commands, ContextMenus, and Emojis from the ids seedcord build wrote', async () => {
        using signer = await signedEnv({
            commands: { ping: { mention: '</ping:7>', id: '7', route: 'ping', description: 'Replies with pong' } },
            contextMenus: { user: { Profile: { id: '8', name: 'Profile', kind: 2 } }, message: {} },
            emojis: { Wave: { name: 'wave', id: '55', animated: false } }
        });

        using seedcord = new EdgeBot(edgeConfig());
        await seedcord.fetch(await signedRequest(signer, ping), undefined, capturingCtx());

        expect(commands.ping?.mention).toBe('</ping:7>');
        expect(userMenus.Profile?.id).toBe('8');
        expect(String(emojis.Wave)).toBe('<:wave:55>');
    });

    it('deploys its commands on the first request when its ids come from Discord', async () => {
        @RegisterCommand('global')
        class Pong extends BuilderComponent<'command'> {
            constructor() {
                super('command');
                this.instance.setName('pong').setDescription('Replies with ping');
            }
        }
        using _files = registerBuiltFiles({ '/commands/Pong.ts': { Pong } });
        using signer = await signedEnv();
        Reflect.set(globalThis, Symbol.for(BAKED_IDS_KEY), IDS_FROM_DISCORD);
        using seedcord = new EdgeBot({ bot: { commands: { path: `${BUILT_ROOT}/commands` } } });
        const put = vi.fn().mockResolvedValue([{ id: '7', name: 'pong', type: ApplicationCommandType.ChatInput }]);
        Object.assign(seedcord.rest, { get: () => Promise.resolve({ verify_key: signer.publicKeyHex }), put });

        const response = await seedcord.fetch(await signedRequest(signer, ping), undefined, capturingCtx());

        expect(response.status).toBe(HttpStatus.Ok);
        expect(commands.pong?.mention).toBe('</pong:7>');
    });

    it('runs a slash handler from the built files', async () => {
        const ran: string[] = [];
        class Ping extends SlashHandler<never> {
            public execute(): Promise<void> {
                ran.push('ping');
                return Promise.resolve();
            }
        }
        storeInteractionRoute(InteractionKind.Slash, 'ping', Ping);
        using _files = registerBuiltFiles({ '/handlers/Ping.ts': { Ping } });
        using signer = await signedEnv();
        const ctx = capturingCtx();

        using seedcord = new EdgeBot(edgeConfig({ handlers: `${BUILT_ROOT}/handlers` }));
        const response = await seedcord.fetch(
            await signedRequest(signer, JSON.stringify(slashPayload('ping'))),
            undefined,
            ctx
        );
        await ctx.settled();

        expect(response.status).toBe(HttpStatus.Accepted);
        expect(ran).toEqual(['ping']);
    });

    it("doesn't warn that a plugin's commands didn't load", async () => {
        @RegisterCommand('global')
        class Poll extends BuilderComponent<'command'> {
            constructor() {
                super('command');
                this.instance.setName('poll').setDescription('Starts a poll');
            }
        }
        class Polls extends Plugin {
            public override readonly contributes = [Poll];
        }
        using signer = await signedEnv();
        using logs = captureLogs();

        using seedcord = new EdgeBot(edgeConfig()).attach('polls', Polls);
        await seedcord.fetch(await signedRequest(signer, ping), undefined, capturingCtx());

        expect(logs.at('warn').filter((line) => line.includes('nothing on this bot loaded'))).toEqual([]);
    });

    it('answers a GET with 404 before reading env or starting plugins', async () => {
        const calls: string[] = [];
        class Recorder extends Plugin {
            public override init(): Promise<void> {
                calls.push('init');
                return Promise.resolve();
            }
        }
        Envapter.useSource(new PortableSource({}));
        using seedcord = new EdgeBot(edgeConfig()).attach('recorder', Recorder);

        const response = await seedcord.fetch(new Request('https://bot.example.com/'), undefined, capturingCtx());

        expect(response.status).toBe(HttpStatus.NotFound);
        expect(calls).toEqual([]);
    });

    it("applies config.logger when it starts, and doesn't change the process's logger before that", async () => {
        using signer = await signedEnv();
        const written: string[] = [];
        // what seedcord dev's codegen copy shares with the CLI
        LoggerChannelRegistry.instance.configure({
            level: 'info',
            console: { kind: 'console', onLog: (record) => written.push(record.message) }
        });
        using seedcord = new EdgeBot({ ...edgeConfig(), logger: { level: 'warn' } });

        new Logger('Cli').info('after construction');
        await seedcord.fetch(await signedRequest(signer, ping), undefined, capturingCtx());
        new Logger('Cli').info('after start');

        expect(written).toContain('after construction');
        expect(written).not.toContain('after start');
    });

    it('answers a signed PING with a PONG', async () => {
        using signer = await signedEnv();
        using seedcord = new EdgeBot(edgeConfig());

        const response = await seedcord.fetch(await signedRequest(signer, ping), undefined, capturingCtx());

        expect(response.status).toBe(HttpStatus.Ok);
        await expect(response.json()).resolves.toEqual({ type: 1 });
    });

    it('runs each plugin init() then ready() once across concurrent first requests', async () => {
        const calls: string[] = [];
        class Counter extends Plugin {
            public override init(): Promise<void> {
                calls.push('init');
                return Promise.resolve();
            }
            public override ready(): Promise<void> {
                calls.push('ready');
                return Promise.resolve();
            }
        }
        using signer = await signedEnv();
        using seedcord = new EdgeBot(edgeConfig()).attach('counter', Counter);

        const requests = [await signedRequest(signer, ping), await signedRequest(signer, ping)];
        await Promise.all(requests.map((request) => seedcord.fetch(request, undefined, capturingCtx())));

        expect(calls).toEqual(['init', 'ready']);
    });

    it('runs a startup task on the first request before plugins in a later phase', async () => {
        const calls: string[] = [];
        class Warm extends Plugin {
            constructor(host: CoreBase) {
                super(host, { init: { phase: StartupPhase.Ready } });
            }
            public override init(): Promise<void> {
                calls.push('plugin init');
                return Promise.resolve();
            }
        }
        using signer = await signedEnv();
        using seedcord = new EdgeBot(edgeConfig()).attach('warm', Warm);
        seedcord.startup.addTask(StartupPhase.Configuration, 'warm-cache', () => {
            calls.push('startup task');
            return Promise.resolve();
        });

        expect(calls).toEqual([]);
        await seedcord.fetch(await signedRequest(signer, ping), undefined, capturingCtx());

        expect(calls).toEqual(['startup task', 'plugin init']);
    });

    it('rolls back a failed plugin start and retries it on the next request', async () => {
        const calls: string[] = [];
        let down = true;
        class Database extends Plugin {
            public override init(): Promise<void> {
                calls.push('database init');
                return Promise.resolve();
            }
            public override dispose(): Promise<void> {
                calls.push('database dispose');
                return Promise.resolve();
            }
        }
        class Cache extends Plugin {
            public override init(): Promise<void> {
                calls.push('cache init');
                if (!down) return Promise.resolve();
                down = false;
                return Promise.reject(new Error('cache is down'));
            }
        }
        using signer = await signedEnv();
        using seedcord = new EdgeBot(edgeConfig()).attach('database', Database).attach('cache', Cache);

        await expect(seedcord.fetch(await signedRequest(signer, ping), undefined, capturingCtx())).rejects.toThrow();
        const retried = await seedcord.fetch(await signedRequest(signer, ping), undefined, capturingCtx());

        expect(retried.status).toBe(HttpStatus.Ok);
        expect(calls).toEqual(['database init', 'cache init', 'database dispose', 'database init', 'cache init']);
    });

    it('runs a subscriber from the built files', async () => {
        const seen: string[] = [];
        @Subscribe(['anyInteraction'])
        class Seen extends Subscriber<'anyInteraction', CoreBase> {
            public execute(): Promise<void> {
                seen.push(String(this.data.interaction.type));
                return Promise.resolve();
            }
        }
        using _files = registerBuiltFiles({ '/subscribers/Seen.ts': { Seen } });
        using signer = await signedEnv();

        using seedcord = new EdgeBot(edgeConfig({ subscribers: `${BUILT_ROOT}/subscribers` }));
        await seedcord.fetch(await signedRequest(signer, unrouted), undefined, capturingCtx());

        await vi.waitFor(() => {
            expect(seen).toEqual(['99']);
        });
    });

    describe('holding the request open', () => {
        it("holds each request's waitUntil open for its own subscribers only", async () => {
            const release = Promise.withResolvers<undefined>();
            let runs = 0;
            @Subscribe(['anyInteraction'])
            class FirstRunStuck extends Subscriber<'anyInteraction', CoreBase> {
                public async execute(): Promise<void> {
                    runs += 1;
                    if (runs === 1) await release.promise;
                }
            }
            using _files = registerBuiltFiles({ '/subscribers/FirstRunStuck.ts': { FirstRunStuck } });
            using signer = await signedEnv();
            using seedcord = new EdgeBot(edgeConfig({ subscribers: `${BUILT_ROOT}/subscribers` }));
            const stuck = capturingCtx();
            const free = capturingCtx();

            await seedcord.fetch(await signedRequest(signer, '{"type":99,"id":"stuck"}'), undefined, stuck);
            await seedcord.fetch(await signedRequest(signer, '{"type":99,"id":"free"}'), undefined, free);

            expect(await settledWithin(free)).toBe('finished');
            expect(await settledWithin(stuck)).toBe('still waiting');

            release.resolve(undefined);
            await stuck.settled();
        });

        it('holds waitUntil open for an async bus.on listener', async () => {
            const release = Promise.withResolvers<undefined>();
            using signer = await signedEnv();
            using seedcord = new EdgeBot(edgeConfig());
            seedcord.bus.on('anyInteraction', () => release.promise);
            const ctx = capturingCtx();

            await seedcord.fetch(await signedRequest(signer, unrouted), undefined, ctx);

            expect(await settledWithin(ctx)).toBe('still waiting');
            release.resolve(undefined);
            await ctx.settled();
        });

        it('holds waitUntil open for an async log sink', async () => {
            const release = Promise.withResolvers<undefined>();
            using signer = await signedEnv();
            using seedcord = new EdgeBot(edgeConfig());
            using _sink = LoggerChannelRegistry.instance.installSink({ kind: 'capture', onLog: () => release.promise });
            seedcord.bus.on('anyInteraction', () => new Logger('Spike').info('logged'));
            const ctx = capturingCtx();

            await seedcord.fetch(await signedRequest(signer, unrouted), undefined, ctx);

            expect(await settledWithin(ctx)).toBe('still waiting');
            release.resolve(undefined);
            await ctx.settled();
        });

        it('holds waitUntil open for a REST call nobody awaited', async () => {
            const release = Promise.withResolvers<undefined>();
            using _queue = vi
                .spyOn(REST.prototype, 'queueRequest')
                .mockReturnValue(release.promise.then(() => new Response('{}')));
            using signer = await signedEnv();
            using seedcord = new EdgeBot(edgeConfig());
            // justified: the fake REST doesn't read the request
            seedcord.bus.on('anyInteraction', () => void seedcord.rest.queueRequest({} as InternalRequest));
            const ctx = capturingCtx();

            await seedcord.fetch(await signedRequest(signer, unrouted), undefined, ctx);

            expect(await settledWithin(ctx)).toBe('still waiting');
            release.resolve(undefined);
            await ctx.settled();
        });

        it('holds the first request open while startup runs', async () => {
            const release = Promise.withResolvers<undefined>();
            using signer = await signedEnv();
            using seedcord = new EdgeBot(edgeConfig());
            seedcord.startup.addTask(StartupPhase.Configuration, 'slow', () => release.promise);
            const ctx = capturingCtx();

            const answered = seedcord.fetch(await signedRequest(signer, unrouted), undefined, ctx);

            expect(await settledWithin(ctx)).toBe('still waiting');
            release.resolve(undefined);
            await answered;
            await ctx.settled();
        });

        it('holds waitUntil open for a subscriber that a startup task published to', async () => {
            const release = Promise.withResolvers<undefined>();
            @Subscribe(['anyInteraction'])
            class StuckAtStartup extends Subscriber<'anyInteraction', CoreBase> {
                public async execute(): Promise<void> {
                    if (this.data.interaction.id === 'startup') await release.promise;
                }
            }
            using _files = registerBuiltFiles({ '/subscribers/StuckAtStartup.ts': { StuckAtStartup } });
            using signer = await signedEnv();
            using seedcord = new EdgeBot(edgeConfig({ subscribers: `${BUILT_ROOT}/subscribers` }));
            seedcord.startup.addTask(StartupPhase.Configuration, 'publishes', () => {
                // justified: the subscriber reads only the id
                seedcord.bus[PublishDefault]('anyInteraction', { interaction: { id: 'startup' } as never });
                return Promise.resolve();
            });
            const ctx = capturingCtx();

            await seedcord.fetch(await signedRequest(signer, unrouted), undefined, ctx);

            expect(await settledWithin(ctx)).toBe('still waiting');
            release.resolve(undefined);
            await ctx.settled();
        });
    });

    it('refuses a plugin attached after the first request started it', async () => {
        using signer = await signedEnv();
        using seedcord = new EdgeBot(edgeConfig());
        await seedcord.fetch(await signedRequest(signer, ping), undefined, capturingCtx());

        expect(() => seedcord.attach('late', Late)).toThrow(
            expect.objectContaining({ code: SeedcordErrorCode.CorePluginAfterInit })
        );
    });

    it('reads core.url from server.url, and throws without one', () => {
        using seedcord = new EdgeBot(edgeConfig());

        expect(() => seedcord.url).toThrow(expect.objectContaining({ code: SeedcordErrorCode.CoreServerUrlUnset }));

        seedcord.config.server = { url: 'https://bot.example.com' };
        expect(seedcord.url.href).toBe('https://bot.example.com/');
    });

    it('rejects a server-only plugin', () => {
        using seedcord = new EdgeBot(edgeConfig());

        // @ts-expect-error ServerOnly declares runtime 'server'
        expect(() => seedcord.attach('serverOnly', ServerOnly)).toThrow(
            expect.objectContaining({ code: SeedcordErrorCode.CorePluginScopeMismatch })
        );
    });

    it('backs core.kv with config.kv', () => {
        const driver = new MemoryDriver();
        using seedcord = new EdgeBot({ ...edgeConfig(), kv: driver });

        expect(seedcord.kv.driver).toBe(driver);
    });

    it('resolves the application id from the token on the first request', async () => {
        using signer = await signedEnv();
        using seedcord = new EdgeBot(edgeConfig());

        expect(() => seedcord.applicationId).toThrow(
            expect.objectContaining({ code: SeedcordErrorCode.CoreApplicationUnavailable })
        );
        await seedcord.fetch(await signedRequest(signer, ping), undefined, capturingCtx());

        expect(seedcord.applicationId).toBe(APP_ID);
    });

    it('allows one Seedcord per isolate, and the first one keeps getting waitUntil reports', async () => {
        using _env = await signedEnv();
        using first = new EdgeBot(edgeConfig());
        const reported: unknown[] = [];
        first.bus.on('unknownException', ({ error }) => reported.push(error));

        expect(() => new Seedcord(edgeConfig())).toThrow(
            expect.objectContaining({ code: SeedcordErrorCode.CoreSingletonViolation })
        );
        const failure = new Error('save failed');
        waitUntil(Promise.reject(failure));
        await vi.waitFor(() => expect(reported).toEqual([failure]));
    });

    describe('after a plugin init times out', () => {
        const calls: string[] = [];
        let hung = Promise.withResolvers<undefined>();
        let first = true;
        class Slow extends Plugin {
            constructor(host: CoreBase) {
                super(host, { init: { timeout: 20 } });
            }
            public override init(): Promise<void> {
                calls.push('init');
                if (!first) return Promise.resolve();
                first = false;
                return hung.promise;
            }
            public override dispose(): Promise<void> {
                calls.push('dispose');
                return Promise.resolve();
            }
        }

        afterEach(() => {
            calls.length = 0;
            hung = Promise.withResolvers<undefined>();
            first = true;
            vi.useRealTimers();
        });

        it('waits for the old init to finish and dispose before it retries', async () => {
            using signer = await signedEnv();
            using seedcord = new EdgeBot(edgeConfig()).attach('slow', Slow);
            const failed = capturingCtx();

            await expect(seedcord.fetch(await signedRequest(signer, ping), undefined, failed)).rejects.toThrow();
            await expect(
                seedcord.fetch(await signedRequest(signer, ping), undefined, capturingCtx())
            ).rejects.toThrow();
            hung.resolve(undefined);
            await failed.settled();
            const retried = await seedcord.fetch(await signedRequest(signer, ping), undefined, capturingCtx());

            expect(retried.status).toBe(HttpStatus.Ok);
            expect(calls).toEqual(['init', 'dispose', 'init']);
        });

        it('retries 25s after the timeout when the old init never settles', async () => {
            using signer = await signedEnv();
            using seedcord = new EdgeBot(edgeConfig()).attach('slow', Slow);
            const failed = capturingCtx();
            const firstRequest = await signedRequest(signer, ping);
            vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });

            const rejected = expect(seedcord.fetch(firstRequest, undefined, failed)).rejects.toThrow();
            await vi.advanceTimersByTimeAsync(20);
            await rejected;
            await vi.advanceTimersByTimeAsync(25_000);
            await failed.settled();
            vi.useRealTimers();
            const retried = await seedcord.fetch(await signedRequest(signer, ping), undefined, capturingCtx());

            expect(retried.status).toBe(HttpStatus.Ok);
            expect(calls).toEqual(['init', 'init']);
        });
    });

    it('refuses a plugin attached while startup runs', async () => {
        using signer = await signedEnv();
        using seedcord = new EdgeBot(edgeConfig());
        let caught: unknown;
        seedcord.startup.addTask(StartupPhase.Configuration, 'attach-late', () => {
            try {
                seedcord.attach('late', Late);
            } catch (error) {
                caught = error;
            }
            return Promise.resolve();
        });

        await seedcord.fetch(await signedRequest(signer, ping), undefined, capturingCtx());

        expect(caught).toMatchObject({ code: SeedcordErrorCode.CorePluginAfterInit });
    });

    it("doesn't read env until the first request", async () => {
        Envapter.useSource(new PortableSource({}));
        using _ids = registerBakedIds({ publicKey: 'ab'.repeat(32) });

        using seedcord = new EdgeBot(edgeConfig());

        await expect(
            seedcord.fetch(new Request('https://bot.example', { method: 'POST' }), undefined, capturingCtx())
        ).rejects.toThrow(expect.objectContaining({ code: SeedcordErrorCode.ConfigMissingEnv }));
    });

    it('rethrows a failed first request on every later one', async () => {
        Envapter.useSource(new PortableSource({}));
        using seedcord = new EdgeBot(edgeConfig());
        const first = await seedcord
            .fetch(new Request('https://bot.example', { method: 'POST' }), undefined, capturingCtx())
            .catch((caught: unknown) => caught);

        using signer = await signedEnv();
        const second = await seedcord
            .fetch(await signedRequest(signer, ping), undefined, capturingCtx())
            .catch((caught: unknown) => caught);

        expect(second).toBe(first);
    });
});

describe('the edge Seedcord kv', () => {
    it('holds waitUntil open for an update that nothing awaited', async () => {
        const release = Promise.withResolvers<undefined>();
        using stored = new MemoryDriver();
        const slow: KvDriver & Disposable = {
            get: async (key) => {
                await release.promise;
                return stored.get(key);
            },
            set: (key, value) => stored.set(key, value),
            delete: (key) => stored.delete(key),
            entries: (prefix) => stored.entries(prefix),
            [Symbol.dispose]: () => undefined
        };
        using signer = await signedEnv();
        using seedcord = new EdgeBot({ ...edgeConfig(), kv: slow });
        const runs = seedcord.kv.collection<number>('runs');
        seedcord.bus.on('anyInteraction', () => void runs.update('unrouted', (count) => (count ?? 0) + 1));
        const ctx = capturingCtx();

        await seedcord.fetch(await signedRequest(signer, unrouted), undefined, ctx);

        // workers freezes a task once its request has ended, and the next update to that key would wait
        // on it forever
        expect(await settledWithin(ctx)).toBe('still waiting');
        release.resolve(undefined);
        await ctx.settled();
        expect(await runs.get('unrouted')).toBe(1);
    });
});
