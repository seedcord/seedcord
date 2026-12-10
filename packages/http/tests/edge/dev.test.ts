import { BuilderComponent, RegisterCommand } from '@seedcord/core';
import { DEV_URL_HEADER, fromDevLogLine, setDevChannel } from '@seedcord/core/internal';
import { Plugin } from '@seedcord/core/plugin';
import { SeedcordErrorCode } from '@seedcord/errors';
import { Logger, LoggerChannelRegistry } from '@seedcord/logger';
import { HttpStatus } from '@seedcord/utils/internal/http';
import { ApplicationCommandType, Routes } from 'discord-api-types/v10';
import { Envapter, PortableSource } from 'envapt';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vite-plus/test';

import { Seedcord } from '#src/edge/Seedcord';
import { BUILT_ROOT, clearBuiltFiles, registerBuiltFiles } from '#tests/helpers/builtFiles';
import { createSigner, signedRequest } from '#tests/helpers/ed25519';
import { APP_ID, VALID_TOKEN } from '#tests/helpers/fixtures';
import { capturingCtx } from '#tests/helpers/interactions';

import type { HttpEdgeConfig } from '#interfaces/Config';
import type { Signer } from '#tests/helpers/ed25519';
import type { CoreBase } from '@seedcord/core';
import type { HmrUpdateEvent } from '@seedcord/types';
import type { DeployedHashes } from '@seedcord/types/internal';

const ping = '{"type":1}';

const config: HttpEdgeConfig = {
    bot: { interactions: { path: null }, commands: { path: null } }
};

interface FakeCli {
    readonly sent: [event: string, data: unknown][];
    events(): string[];
    start(): void;
    save(event: HmrUpdateEvent): void;
}

// the channel that seedcord dev opens to the worker. startup waits on both answers, the way it does with the real CLI
function connectCli(deployed?: DeployedHashes): FakeCli {
    const sent: [string, unknown][] = [];
    const handlers = new Map<string, (data: unknown) => void>();
    setDevChannel({
        send: (event, data) => {
            sent.push([event, data]);
            if (event === 'seedcord:read-deployed') handlers.get('seedcord:last-deploy')?.({ deployed });
            else if (event === 'seedcord:read-bot-imports') handlers.get('seedcord:bot-imports')?.({ imports: [] });
        },
        // justified: the fake stores every handler under one signature
        on: (event, handler) => handlers.set(event, handler as (data: unknown) => void),
        off: (event) => handlers.delete(event)
    });
    return {
        sent,
        events: () => sent.map(([event]) => event),
        start: () => handlers.get('seedcord:start')?.({ colorLevel: 0, url: 'http://localhost:3000', port: 3000 }),
        save: (event) => handlers.get('seedcord:hmr')?.(event)
    };
}

// no-console flags the calls these tests make on purpose
const terminal = console;

// forwardLogsToCli patches the console for the life of the isolate
const consoleBefore = Object.getOwnPropertyDescriptors(terminal);

function restoreConsole(): void {
    for (const key of Reflect.ownKeys(terminal)) {
        if (!Object.hasOwn(consoleBefore, key)) Reflect.deleteProperty(terminal, key);
    }
    for (const [key, descriptor] of Object.entries(consoleBefore)) Object.defineProperty(terminal, key, descriptor);
}

// workerd prints these and seedcord dev reads them back out of its console output
function consoleLines(): () => string[] {
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    onTestFinished(() => log.mockRestore());
    return () => log.mock.calls.map((args) => String(args[0]));
}

async function liveEnv(): Promise<Signer> {
    const signer = await createSigner();
    Envapter.useSource(new PortableSource({ DISCORD_BOT_TOKEN: VALID_TOKEN, DISCORD_PUBLIC_KEY: signer.publicKeyHex }));
    return signer;
}

function stubDiscord(seedcord: Seedcord): void {
    const get = vi.fn((route: string) => (route === Routes.user('@me') ? { username: 'wave-bot' } : {}));
    Object.assign(seedcord.rest, { get });
}

describe('the edge Seedcord under seedcord dev', () => {
    afterEach(() => {
        // @ts-expect-error singleton reset between tests
        Seedcord.release();
        setDevChannel(undefined);
        clearBuiltFiles();
        // each bot installs its log forwarder on the process-wide registry
        LoggerChannelRegistry.instance.reset();
        restoreConsole();
    });

    it('starts when the CLI asks and answers without baked ids', async () => {
        const cli = connectCli();
        const signer = await liveEnv();
        const seedcord = new Seedcord(config);
        stubDiscord(seedcord);

        cli.start();

        await vi.waitFor(() => expect(cli.sent).toContainEqual(['seedcord:started', { username: 'wave-bot' }]));
        const response = await seedcord.fetch(await signedRequest(signer, ping), undefined, capturingCtx());
        expect(response.status).toBe(HttpStatus.Ok);
        expect(seedcord.url.href).toBe('http://localhost:3000/');
    });

    it.each([
        ['//other.test/page?x=1', 'http://127.0.0.1:3000/page?x=1'],
        // the first parse turns /./ into a path that starts with two slashes
        ['/.//other.test/page?x=1', 'http://127.0.0.1:3000//other.test/page?x=1']
    ])('keeps its own origin when the dev header is %s', async (header, expected) => {
        const seen: string[] = [];
        class Recorder extends Plugin {
            public override fetch(request: Request): Response {
                seen.push(request.url);
                return new Response('ok');
            }
        }
        const cli = connectCli();
        await liveEnv();
        const seedcord = new Seedcord(config).attach('recorder', Recorder);
        stubDiscord(seedcord);
        cli.start();
        await vi.waitFor(() => expect(cli.events()).toContain('seedcord:started'));

        const headers = { [DEV_URL_HEADER]: header };
        await seedcord.fetch(new Request('http://127.0.0.1:3000/', { headers }), undefined, capturingCtx());

        expect(seen).toEqual([expected]);
    });

    it('deploys the commands from the bot files when it starts', async () => {
        @RegisterCommand('global')
        class Ping extends BuilderComponent<'command'> {
            constructor() {
                super('command');
                this.instance.setName('ping').setDescription('Replies with pong');
            }
        }
        registerBuiltFiles({ '/commands/Ping.ts': { Ping } });
        const cli = connectCli();
        await liveEnv();
        const seedcord = new Seedcord({
            ...config,
            bot: { ...config.bot, commands: { path: `${BUILT_ROOT}/commands` } }
        });
        stubDiscord(seedcord);
        const put = vi.fn().mockResolvedValue([{ id: '7', name: 'ping', type: ApplicationCommandType.ChatInput }]);
        Object.assign(seedcord.rest, { put });

        cli.start();

        await vi.waitFor(() =>
            expect(cli.events()).toEqual([
                'seedcord:read-deployed',
                'seedcord:commands-deployed',
                'seedcord:commands-deployed',
                'seedcord:discord-endpoints',
                'seedcord:started'
            ])
        );
        expect(cli.sent).toContainEqual([
            'seedcord:discord-endpoints',
            { port: 3000, interactions: true, webhookTypes: [] }
        ]);
        expect(put).toHaveBeenCalledWith(Routes.applicationCommands(APP_ID), expect.anything());
    });

    it('reads the ids and skips the deploy when the CLI passes the hashes of an unchanged deploy', async () => {
        @RegisterCommand('global')
        class Ping extends BuilderComponent<'command'> {
            constructor() {
                super('command');
                this.instance.setName('ping').setDescription('Replies with pong');
            }
        }
        registerBuiltFiles({ '/commands/Ping.ts': { Ping } });
        const deployedPing = [{ id: '7', name: 'ping', type: ApplicationCommandType.ChatInput }];
        const commandsConfig = { ...config, bot: { ...config.bot, commands: { path: `${BUILT_ROOT}/commands` } } };
        await liveEnv();

        const first = connectCli();
        const firstBot = new Seedcord(commandsConfig);
        stubDiscord(firstBot);
        Object.assign(firstBot.rest, { put: vi.fn().mockResolvedValue(deployedPing) });
        first.start();
        await vi.waitFor(() => expect(first.events()).toContain('seedcord:started'));
        const [, deployed] = first.sent.findLast(([event]) => event === 'seedcord:commands-deployed') ?? [];
        // @ts-expect-error singleton reset between the two starts
        Seedcord.release();

        const cli = connectCli(deployed as DeployedHashes);
        const seedcord = new Seedcord(commandsConfig);
        const put = vi.fn();
        const get = vi.fn((route: string) => {
            if (route === Routes.user('@me')) return { username: 'wave-bot' };
            return route === Routes.applicationCommands(APP_ID) ? deployedPing : {};
        });
        Object.assign(seedcord.rest, { get, put });
        cli.start();

        await vi.waitFor(() => expect(cli.events()).toContain('seedcord:started'));
        expect(put).not.toHaveBeenCalled();
        expect(get).toHaveBeenCalledWith(Routes.applicationCommands(APP_ID), expect.anything());
    });

    it('deploys on a second start after the emojis failed to load the first time', async () => {
        @RegisterCommand('global')
        class Ping extends BuilderComponent<'command'> {
            constructor() {
                super('command');
                this.instance.setName('ping').setDescription('Replies with pong');
            }
        }
        registerBuiltFiles({ '/commands/Ping.ts': { Ping } });
        const cli = connectCli();
        await liveEnv();
        const seedcord = new Seedcord({
            ...config,
            bot: { ...config.bot, commands: { path: `${BUILT_ROOT}/commands` }, emojis: { Wave: 'wave' } }
        });
        let emojiReads = 0;
        const get = vi.fn((route: string) => {
            if (route === Routes.user('@me')) return { username: 'wave-bot' };
            if (route !== Routes.applicationEmojis(APP_ID)) return {};
            emojiReads++;
            if (emojiReads === 1) return Promise.reject(new Error('discord answered 500'));
            return { items: [{ name: 'wave', id: '55' }] };
        });
        const put = vi.fn().mockResolvedValue([{ id: '7', name: 'ping', type: ApplicationCommandType.ChatInput }]);
        Object.assign(seedcord.rest, { get, put });

        cli.start();
        await vi.waitFor(() => expect(cli.events()).toEqual(['seedcord:start-failed']));
        cli.start();

        await vi.waitFor(() =>
            expect(cli.events()).toEqual([
                'seedcord:start-failed',
                'seedcord:read-deployed',
                'seedcord:commands-deployed',
                'seedcord:commands-deployed',
                'seedcord:discord-endpoints',
                'seedcord:started'
            ])
        );
        expect(put).toHaveBeenCalledOnce();
    });

    it("passes a saved file to a plugin's onHmr once started", async () => {
        const saved: string[] = [];
        class Cache extends Plugin {
            public override onHmr(event: HmrUpdateEvent): Promise<void> {
                saved.push(event.file);
                return Promise.resolve();
            }
        }
        const cli = connectCli();
        await liveEnv();
        const seedcord = new Seedcord(config).attach('cache', Cache);
        stubDiscord(seedcord);
        cli.start();
        await vi.waitFor(() =>
            expect(cli.events()).toEqual([
                'seedcord:read-bot-imports',
                'seedcord:discord-endpoints',
                'seedcord:started'
            ])
        );

        cli.save({ file: '/bot/config/cache.json', type: 'update' });

        await vi.waitFor(() => expect(saved).toEqual(['/bot/config/cache.json']));
    });

    it("prompts a commands refresh for a file that a plugin's registerCommandFiles matches", async () => {
        @RegisterCommand('global')
        class Ping extends BuilderComponent<'command'> {
            constructor() {
                super('command');
                this.instance.setName('ping').setDescription('Replies with pong');
            }
        }
        class Descriptions extends Plugin {
            public constructor(host: CoreBase) {
                super(host);
                this.registerCommandFiles([`${BUILT_ROOT}/descriptions/*.txt`]);
            }
        }
        registerBuiltFiles({ '/commands/Ping.ts': { Ping } });
        const cli = connectCli();
        await liveEnv();
        const seedcord = new Seedcord({
            ...config,
            bot: { ...config.bot, commands: { path: `${BUILT_ROOT}/commands` } }
        }).attach('descriptions', Descriptions);
        stubDiscord(seedcord);
        Object.assign(seedcord.rest, { put: vi.fn().mockResolvedValue([]) });
        cli.start();
        await vi.waitFor(() => expect(cli.events()).toContain('seedcord:started'));

        cli.save({ file: `${BUILT_ROOT}/descriptions/ping.txt`, type: 'update' });

        await vi.waitFor(() => expect(cli.events()).toContain('seedcord:commands-update-prompt'));
    });

    it('writes each log to the console for the CLI as it happens', async () => {
        connectCli();
        await liveEnv();
        const lines = consoleLines();
        void new Seedcord(config);

        new Logger('Cache', { channel: 'bot' }).info('warming the cache');

        expect(lines().map(fromDevLogLine)).toContainEqual(
            expect.objectContaining({ label: 'Cache', message: 'warming the cache' })
        );
    });

    it("sends the bot's own console calls to the CLI as Console records", async () => {
        connectCli();
        await liveEnv();
        const lines = consoleLines();
        void new Seedcord(config);

        terminal.warn('quota at %d%%', 90);
        terminal.log({ guilds: 3 });
        terminal.table([{ id: 7 }]);

        const records = lines().map(fromDevLogLine);
        expect(records).toContainEqual(
            expect.objectContaining({ label: 'Console', level: 'info', args: [[{ id: 7 }]] })
        );
        expect(records).toContainEqual(
            expect.objectContaining({ label: 'Console', level: 'warn', message: 'quota at %d%%', args: [90] })
        );
        expect(records).toContainEqual(
            expect.objectContaining({ label: 'Console', level: 'info', message: '', args: [{ guilds: 3 }] })
        );
    });

    it('sends console.trace as a Trace error with the stack from where it was called', async () => {
        connectCli();
        await liveEnv();
        const lines = consoleLines();
        void new Seedcord(config);

        terminal.trace('cache misses %d', 3);

        const trace = lines()
            .map(fromDevLogLine)
            .flatMap((record) => record?.args ?? [])
            .find((arg): arg is Error => Error.isError(arg) && arg.name === 'Trace');
        expect(trace?.message).toBe('cache misses 3');
        expect(trace?.stack?.split('\n')[1]).toContain('dev.test.ts');
    });

    it("prints a sink's own console line straight to the terminal", async () => {
        connectCli();
        await liveEnv();
        const lines = consoleLines();
        void new Seedcord(config);
        LoggerChannelRegistry.instance.installSink({
            kind: 'capture',
            onLog: (record) => terminal.log(`echo ${record.message}`)
        });

        terminal.log('first');

        expect(lines().filter((line) => line.includes('first'))).toHaveLength(2);
    });

    it('sends the logs its own constructor wrote', async () => {
        connectCli();
        await liveEnv();
        const lines = consoleLines();

        void new Seedcord(config);

        expect(lines().map(fromDevLogLine)).toContainEqual(
            expect.objectContaining({ label: 'HMR', message: 'Enabled' })
        );
    });

    it('sends the error back when the start fails, and requests fail with it too', async () => {
        const cli = connectCli();
        Envapter.useSource(new PortableSource({}));
        const seedcord = new Seedcord(config);

        cli.start();

        await vi.waitFor(() => expect(cli.events()).toEqual(['seedcord:start-failed']));
        const [, failed] = cli.sent.find(([event]) => event === 'seedcord:start-failed') ?? [];
        expect(failed).toHaveProperty(['error', 'code'], SeedcordErrorCode.ConfigMissingEnv);
        await expect(
            seedcord.fetch(new Request('https://bot.example', { method: 'POST' }), undefined, capturingCtx())
        ).rejects.toHaveProperty('code', SeedcordErrorCode.ConfigMissingEnv);
    });
});
