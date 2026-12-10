import { EventEmitter } from 'node:events';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { StateFolder } from '@seedcord/cli-prompts';
import { Logger } from '@seedcord/logger';
import {
    type Mock,
    type MockInstance,
    afterAll,
    afterEach,
    beforeEach,
    describe,
    expect,
    it,
    onTestFinished,
    vi
} from 'vite-plus/test';

import { HmrPlugin } from '#commands/dev/runtime/HmrPlugin';
import { RestartFiles } from '#commands/dev/runtime/RestartFiles';
import { ProjectFiles } from '#core/project/ProjectFiles';
import { realPath } from '#core/project/realPath';
import { resolvedConfigOf } from '#tests/resolvedConfigOf';
import { silentLogger } from '#tests/silentLogger';

import type { DevEvent } from '#commands/dev/runtime/events';
import type { ResolvedSeedcordConfig } from '#core/config/schema';
import type { BotLayout } from '@seedcord/utils/internal';
import type { EnvironmentModuleNode, HotUpdateOptions, Plugin, ViteDevServer } from 'vite';

type PartialEnvironment = Parameters<NonNullable<Plugin['applyToEnvironment']>>[0];

const HMR_EVENT_NAME = 'seedcord:hmr';

// these files have to exist. otherwise the plugin turns each update into a delete
const projectRoot = realPath(mkdtempSync(join(tmpdir(), 'seedcord-hmr-')));
for (const saved of [
    'src/commands/ping.ts',
    'src/commands/Click.ts',
    'src/components/Button.ts',
    'src/config/limits.ts',
    'src/migrations/001-create-users.ts'
]) {
    mkdirSync(dirname(join(projectRoot, saved)), { recursive: true });
    writeFileSync(join(projectRoot, saved), '');
}
afterAll(() => {
    rmSync(projectRoot, { recursive: true, force: true });
});

function watcherMock(): EventEmitter & { add: Mock } {
    return Object.assign(new EventEmitter(), { add: vi.fn() });
}

interface FakeEnvironment {
    name: 'client' | 'seedcord';
    moduleGraph: { getModulesByFile: Mock; invalidateModule: Mock };
}

function environment(name: FakeEnvironment['name']): FakeEnvironment {
    return { name, moduleGraph: { getModulesByFile: vi.fn(), invalidateModule: vi.fn() } };
}

function moduleNode(file: string, importers: EnvironmentModuleNode[] = []): EnvironmentModuleNode {
    // the plugin reads only file and importers
    return { file, importers: new Set(importers) } as unknown as EnvironmentModuleNode;
}

// runs the hook the way vite does, and skips environments applyToEnvironment rejects
async function callHotUpdate(
    plugin: HmrPlugin,
    env: FakeEnvironment,
    type: HotUpdateOptions['type'],
    file: string,
    modules: EnvironmentModuleNode[] = []
): Promise<void> {
    const { hotUpdate: hook, applyToEnvironment } = plugin.plugin;
    if (typeof hook !== 'function') throw new TypeError('HmrPlugin.hotUpdate is not a function hook');
    // justified: applyToEnvironment reads only environment.name
    if (applyToEnvironment && !(await applyToEnvironment(env as unknown as PartialEnvironment))) return;

    // the plugin reads only environment.name and environment.moduleGraph
    const context = { environment: env } as unknown as ThisParameterType<typeof hook>;
    // an empty graph stands in for the deprecated server.moduleGraph
    const server = { moduleGraph: environment('seedcord').moduleGraph } as unknown as ViteDevServer;
    await hook.call(context, { type, file, modules, server, timestamp: Date.now(), read: vi.fn() });
}

// vite runs the client environment's hook first, then the bot's
async function viteHotUpdate(
    plugin: HmrPlugin,
    type: HotUpdateOptions['type'],
    file: string,
    botModules: EnvironmentModuleNode[] = [],
    bot = environment('seedcord')
): Promise<void> {
    await callHotUpdate(plugin, environment('client'), type, file);
    await callHotUpdate(plugin, bot, type, file, botModules);
}

interface ConfiguredPlugin {
    plugin: HmrPlugin;
    watcher: EventEmitter;
    listeners: Map<string, (data: unknown) => void>;
    sent: Mock;
    events: DevEvent[];
}

// the last-deploy tests below write to their own folder
const STATE = StateFolder.inProject(process.cwd(), silentLogger);

function layoutOf(config: ResolvedSeedcordConfig): BotLayout {
    return new ProjectFiles(config).layout;
}

function restartFilesOf(config: ResolvedSeedcordConfig): RestartFiles {
    return new RestartFiles(config, layoutOf(config), []);
}

// every fixture file counts as changed after the plugin started watching
const WATCHED_SINCE_EPOCH = 0;

function configuredPlugin(
    config: ConstructorParameters<typeof HmrPlugin>[0],
    state = STATE,
    watchedSince = WATCHED_SINCE_EPOCH
): ConfiguredPlugin {
    const plugin = new HmrPlugin(config, state, restartFilesOf(config), layoutOf(config), watchedSince);
    onTestFinished(() => plugin.close());
    const listeners = new Map<string, (data: unknown) => void>();
    // justified: spy on the private `hot` getter
    const hotHost = plugin as unknown as { hot: { send: Mock; on: Mock } };
    const sent = vi.fn();
    vi.spyOn(hotHost, 'hot', 'get').mockReturnValue({
        send: sent,
        on: vi.fn((event: string, cb: (data: unknown) => void) => listeners.set(event, cb))
    });

    const events: DevEvent[] = [];
    plugin.on('event', (event: DevEvent) => events.push(event));

    const watcher = watcherMock();
    const server = {
        watcher,
        environments: { seedcord: { hot: { send: vi.fn(), on: vi.fn() } } }
    } as unknown as ViteDevServer;
    (plugin.plugin.configureServer as (s: ViteDevServer) => void)(server);

    return { plugin, watcher, listeners, sent, events };
}

describe('HmrPlugin', () => {
    let hmrPlugin: HmrPlugin;
    const mockConfig = resolvedConfigOf(projectRoot, {
        root: projectRoot,
        instance: realPath(join(projectRoot, 'src/Seedcord.ts'))
    });

    const srcRoot = realPath(join(projectRoot, 'src'));
    let trace: MockInstance<Logger['trace']>;

    beforeEach(() => {
        for (const level of ['info', 'warn', 'error', 'debug'] as const) {
            vi.spyOn(Logger.prototype, level).mockImplementation(() => undefined);
        }
        trace = vi.spyOn(Logger.prototype, 'trace').mockImplementation(() => undefined);
        hmrPlugin = new HmrPlugin(
            mockConfig,
            STATE,
            restartFilesOf(mockConfig),
            layoutOf(mockConfig),
            WATCHED_SINCE_EPOCH
        );
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('copies the config rollback flag onto the hmr payload', async () => {
        const plugin = new HmrPlugin(
            { ...mockConfig, hmr: { rollback: false } },
            STATE,
            restartFilesOf(mockConfig),
            layoutOf(mockConfig),
            WATCHED_SINCE_EPOCH
        );
        const hotSend = vi.fn();
        // justified: spy on the private `hot` getter
        const hotHost = plugin as unknown as { hot: { send: typeof hotSend; on: ReturnType<typeof vi.fn> } };
        vi.spyOn(hotHost, 'hot', 'get').mockReturnValue({ send: hotSend, on: vi.fn() });

        const file = join(projectRoot, 'src/commands/ping.ts');
        await viteHotUpdate(plugin, 'create', file);

        expect(hotSend).toHaveBeenCalledWith(HMR_EVENT_NAME, expect.objectContaining({ file, rollback: false }));
    });

    it('relays the endpoints that the framework reports', () => {
        const { listeners, events } = configuredPlugin(mockConfig);
        const endpoints = { port: 4000, interactions: true, webhookTypes: [] };

        listeners.get('seedcord:discord-endpoints')?.(endpoints);

        expect(events).toContainEqual({ type: 'discord-endpoints', endpoints });
    });

    describe('the last deploy', () => {
        const deployed = { applicationId: 'app-1', scopes: { global: 'a1b2', '111': 'c3d4' } };

        function withState(): ConfiguredPlugin {
            const dir = mkdtempSync(join(tmpdir(), 'seedcord-hmr-state-'));
            onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
            return configuredPlugin(mockConfig, StateFolder.inProject(dir, silentLogger));
        }

        it('answers a read with the deploy the framework reported for that application', () => {
            const { listeners, sent } = withState();

            listeners.get('seedcord:commands-deployed')?.(deployed);
            listeners.get('seedcord:read-deployed')?.({ applicationId: 'app-1' });

            expect(sent).toHaveBeenCalledWith('seedcord:last-deploy', { deployed });
        });

        it('answers undefined for a deploy saved for another application', () => {
            const { listeners, sent } = withState();

            listeners.get('seedcord:commands-deployed')?.(deployed);
            listeners.get('seedcord:read-deployed')?.({ applicationId: 'app-2' });

            expect(sent).toHaveBeenCalledWith('seedcord:last-deploy', { deployed: undefined });
        });
    });

    it.each(['migrations/**', './migrations/**', join(srcRoot, 'migrations/**')])(
        'asks for a restart on a save matching the plugin pattern %s',
        async (pattern) => {
            const { plugin, listeners, events } = configuredPlugin({ ...mockConfig, root: srcRoot });

            listeners.get('seedcord:register-critical-files')?.({ patterns: [pattern] });
            await viteHotUpdate(plugin, 'update', join(srcRoot, 'migrations/001-create-users.ts'));

            expect(events).toContainEqual({ type: 'change-needs', needs: 'restart' });
        }
    );

    it('asks for a restart on a lockfile save beside the config of a bot rooted at ./src', async () => {
        const config = { ...mockConfig, root: srcRoot };
        const lockfile = join(projectRoot, 'pnpm-lock.yaml');
        writeFileSync(lockfile, '');
        const { plugin, events } = configuredPlugin(config);

        await viteHotUpdate(plugin, 'update', lockfile);

        expect(events).toContainEqual({ type: 'change-needs', needs: 'restart' });
    });

    it('asks for a restart on a save matching a ./ pattern in hmr.restart', async () => {
        const { plugin, events } = configuredPlugin({
            ...mockConfig,
            root: srcRoot,
            hmr: { restart: ['./config/**'] }
        });

        await viteHotUpdate(plugin, 'update', join(srcRoot, 'config/limits.ts'));

        expect(events).toContainEqual({ type: 'change-needs', needs: 'restart' });
    });

    it.each([
        ['saved while dev read it', -60_000, [{ type: 'change-needs', needs: 'restart' }]],
        ['saved before dev read it', 60_000, []]
    ] as const)('reports a config file %s once the watcher starts', (_case, offsetMs, expected) => {
        const dir = realPath(mkdtempSync(join(tmpdir(), 'seedcord-hmr-config-')));
        onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
        writeFileSync(join(dir, 'seedcord.config.ts'), 'export default {};\n');
        const config = resolvedConfigOf(dir, { root: dir, instance: realPath(join(dir, 'bot.ts')) });

        const { events } = configuredPlugin(config, STATE, Date.now() + offsetMs);

        expect(events).toStrictEqual(expected);
    });

    describe('configureServer (File Events)', () => {
        let serverMock: ViteDevServer;
        let watcher: EventEmitter;
        let hotSendMock: Mock;

        beforeEach(() => {
            watcher = watcherMock();
            hotSendMock = vi.fn();

            // eslint-disable-next-line @typescript-eslint/no-explicit-any -- spy on the private `hot` getter
            vi.spyOn(hmrPlugin as any, 'hot', 'get').mockReturnValue({
                send: hotSendMock,
                on: vi.fn()
            });

            serverMock = {
                watcher,
                environments: {
                    seedcord: {
                        hot: {
                            send: vi.fn(),
                            on: vi.fn()
                        }
                    }
                },
                hot: {
                    send: vi.fn(),
                    on: vi.fn()
                }
            } as unknown as ViteDevServer;

            const plugin = hmrPlugin.plugin;
            if (typeof plugin.configureServer === 'function') {
                // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-assertion -- Vite types configureServer with a `this` context, which blocks a direct call
                (plugin.configureServer as (server: ViteDevServer) => void)(serverMock);
            }
        });

        it('should handle "addDir" event as "createDir"', () => {
            const file = join(projectRoot, 'src/commands/group');
            watcher.emit('addDir', file);

            expect(trace).toHaveBeenCalledWith(expect.stringContaining('CREATEDIR'));
            expect(hotSendMock).toHaveBeenCalledWith(HMR_EVENT_NAME, {
                file,
                type: 'createDir',
                rollback: true
            });
        });

        it('should handle "unlinkDir" event as "deleteDir"', () => {
            const file = join(projectRoot, 'src/commands/group');
            watcher.emit('unlinkDir', file);

            expect(trace).toHaveBeenCalledWith(expect.stringContaining('DELETEDIR'));
            expect(hotSendMock).toHaveBeenCalledWith(HMR_EVENT_NAME, {
                file,
                type: 'deleteDir',
                rollback: true
            });
        });
    });

    describe('hotUpdate', () => {
        const file = join(projectRoot, 'src/components/Button.ts');
        const importerFile = join(projectRoot, 'src/commands/Click.ts');
        let hotSendMock: Mock;

        beforeEach(() => {
            hotSendMock = vi.fn();
            // eslint-disable-next-line @typescript-eslint/no-explicit-any -- spy on the private `hot` getter
            vi.spyOn(hmrPlugin as any, 'hot', 'get').mockReturnValue({ send: hotSendMock, on: vi.fn() });
        });

        it("sends one update carrying the importers from the bot's graph", async () => {
            await viteHotUpdate(hmrPlugin, 'update', file, [moduleNode(file, [moduleNode(importerFile)])]);

            expect(hotSendMock.mock.calls).toEqual([
                [HMR_EVENT_NAME, { file, type: 'update', affectedModules: [file, importerFile], rollback: true }]
            ]);
        });

        it('sends one delete carrying the importers of the deleted file', async () => {
            await viteHotUpdate(hmrPlugin, 'delete', file, [moduleNode(file, [moduleNode(importerFile)])]);

            expect(hotSendMock.mock.calls).toEqual([
                [HMR_EVENT_NAME, { file, type: 'delete', affectedModules: [file, importerFile], rollback: true }]
            ]);
        });

        it('skips an event for a file nobody saved after dev started', async () => {
            const { plugin, sent } = configuredPlugin(mockConfig, STATE, Date.now() + 60_000);

            await viteHotUpdate(plugin, 'update', file, [moduleNode(file)]);

            expect(sent).not.toHaveBeenCalled();
        });

        it('sends a delete for an update to a file that was deleted', async () => {
            const gone = join(projectRoot, 'src/components/Gone.ts');

            await viteHotUpdate(hmrPlugin, 'update', gone, [moduleNode(gone, [moduleNode(importerFile)])]);

            expect(hotSendMock.mock.calls).toEqual([
                [HMR_EVENT_NAME, { file: gone, type: 'delete', affectedModules: [gone, importerFile], rollback: true }]
            ]);
        });

        it("lists the file itself when the graph doesn't have a module for it yet", async () => {
            await viteHotUpdate(hmrPlugin, 'create', file);

            expect(hotSendMock.mock.calls).toEqual([
                [HMR_EVENT_NAME, { file, type: 'create', affectedModules: [file], rollback: true }]
            ]);
        });

        it('follows the importers of every module a file has', async () => {
            const plain = moduleNode(file);
            const imported = moduleNode(file, [moduleNode(importerFile)]);

            await callHotUpdate(hmrPlugin, environment('seedcord'), 'update', file, [plain, imported]);

            expect(hotSendMock).toHaveBeenCalledWith(
                HMR_EVENT_NAME,
                expect.objectContaining({ affectedModules: [file, importerFile] })
            );
        });

        it("invalidates the modules of every affected file in the bot's graph", async () => {
            const fileNode = moduleNode(file, [moduleNode(importerFile)]);
            const importerNode = moduleNode(importerFile);
            const bot = environment('seedcord');
            bot.moduleGraph.getModulesByFile.mockImplementation((target: string) =>
                target === file ? new Set([fileNode]) : new Set([importerNode])
            );

            await viteHotUpdate(hmrPlugin, 'update', file, [fileNode], bot);

            expect(bot.moduleGraph.invalidateModule.mock.calls).toEqual([[fileNode], [importerNode]]);
        });

        it('sends a save that comes right after a create', async () => {
            await viteHotUpdate(hmrPlugin, 'create', file);
            await viteHotUpdate(hmrPlugin, 'update', file);

            expect(hotSendMock.mock.calls.map(([, payload]) => (payload as { type: string }).type)).toEqual([
                'create',
                'update'
            ]);
        });

        it('sends one event for two saves inside the debounce window', async () => {
            await viteHotUpdate(hmrPlugin, 'update', file);
            await viteHotUpdate(hmrPlugin, 'update', file);

            expect(hotSendMock).toHaveBeenCalledTimes(1);
        });

        it('sends a save again once the debounce window has passed', async () => {
            vi.useFakeTimers();
            await viteHotUpdate(hmrPlugin, 'update', file);
            vi.advanceTimersByTime(300);
            await viteHotUpdate(hmrPlugin, 'update', file);
            vi.useRealTimers();

            expect(hotSendMock).toHaveBeenCalledTimes(2);
        });

        it('stops at a circular import', async () => {
            const a = moduleNode(file);
            const b = moduleNode(importerFile, [a]);
            a.importers.add(b);

            await viteHotUpdate(hmrPlugin, 'update', file, [a]);

            expect(hotSendMock).toHaveBeenCalledWith(
                HMR_EVENT_NAME,
                expect.objectContaining({ affectedModules: [file, importerFile] })
            );
        });
    });
});
