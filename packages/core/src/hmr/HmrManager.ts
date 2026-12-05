// import.meta.hot only really needs types in this file
/// <reference types="vite/client" />
import { paint } from '@seedcord/errors';
import { Logger } from '@seedcord/logger';
import { KeyedQueue } from '@seedcord/utils/internal';
import { Envapter } from 'envapt';

import { settleWithin, TASK_HEADROOM_MS } from '#src/lifecycle/withTimeout';

import { getDevChannel, setDevChannel } from './devChannel';
import { PluginReloader } from './PluginReloader';
import { wrapHot } from './wrapHot';

import type { InFlight } from '#src/lifecycle/InFlight';
import type { CliChannel } from './devChannel';
import type { ReloadablePlugins } from './PluginReloader';
import type { HmrAware } from '@seedcord/types';
import type { HmrSave, SeedcordCliEvents, SeedcordFrameworkEvents } from '@seedcord/types/internal';

// the only raw `import.meta.hot` read in the framework
export function connectDevChannel(): CliChannel | undefined {
    if (import.meta.hot) setDevChannel(wrapHot<SeedcordFrameworkEvents, SeedcordCliEvents>(import.meta.hot));
    return getDevChannel();
}

// long enough for a handler to answer inside discord's 3s deadline
export const RELOAD_PAUSE_MS = 5000;

// learn() takes a few ms. this cap only matters if the CLI never answers. saves then ask for a restart
const LEARN_WAIT_MS = 5000;
export const LEARN_TASK_TIMEOUT_MS = LEARN_WAIT_MS + TASK_HEADROOM_MS;

export class HmrManager {
    private readonly logger = new Logger('HMR', { channel: 'hmr' });
    private readonly listeners = new Set<HmrAware>();
    private readonly saves = new KeyedQueue();
    private readonly gates = new Set<InFlight>();
    private plugins?: PluginReloader;
    private learned?: Promise<void>;
    private stopped = false;

    private constructor(private readonly channel: CliChannel) {
        this.logger.debug('Enabled');
        channel.on('seedcord:hmr', (payload) => void this.saves.run('hmr', () => this.handleUpdate(payload)));
        channel.on('vite:beforeFullReload', () => channel.send('seedcord:full-reload', {}));
    }

    // only seedcord dev opens a channel. even then, files reload only in development and test mode
    public static listenTo(channel: CliChannel | undefined): HmrManager | undefined {
        if (!channel || !(Envapter.isDevelopment || Envapter.isTest)) return undefined;
        return new HmrManager(channel);
    }

    public register(listener: HmrAware): void {
        this.listeners.add(listener);
    }

    public unregister(listener: HmrAware): void {
        this.listeners.delete(listener);
    }

    // new requests and events wait at this gate while seedcord dev swaps plugins
    public pauseDuringReloads(gate: InFlight): void {
        this.gates.add(gate);
    }

    public async stop(): Promise<void> {
        this.stopped = true;
        // a running reload can be starting a plugin that shutdown is about to dispose
        await this.saves.run('hmr', () => Promise.resolve());
    }

    // startup waits for this. if you save a file before learn() imports it, vite loads the new class and learn() can't match it
    public reloadPlugins(plugins: ReloadablePlugins): Promise<void> {
        // an edge bot runs its startup again when the first run fails
        if (this.learned) return this.learned;
        // without the CLI's answer, saving a file that the bot file imports asks for a restart. that's right while the bot doesn't attach any plugins
        if (plugins.attachments.length === 0) return Promise.resolve();

        const reloader = new PluginReloader(plugins, this);
        this.plugins = reloader;
        const learned = Promise.withResolvers<undefined>();
        // queued with the updates because learn() has to finish before the next update runs
        this.channel.on(
            'seedcord:bot-imports',
            ({ imports }) =>
                void this.saves
                    .run('hmr', () => reloader.learn(imports))
                    .then(
                        () => learned.resolve(undefined),
                        () => learned.resolve(undefined)
                    )
        );
        this.channel.send('seedcord:read-bot-imports', {});
        this.learned = settleWithin(learned.promise, LEARN_WAIT_MS);
        return this.learned;
    }

    public async pauseGates(): Promise<() => void> {
        const resumes = await Promise.all(this.gates.values().map((gate) => gate.pause(RELOAD_PAUSE_MS)));
        return () => {
            for (const resume of resumes) resume();
        };
    }

    private async handleUpdate({ botImports, ...update }: HmrSave): Promise<void> {
        if (this.stopped) return;
        // plugins go first so a replaced plugin's old instance doesn't get this update
        if (botImports && !(await this.plugins?.reloadedWithoutRestart(botImports))) {
            this.channel.send('seedcord:restart-required', { file: update.file });
            return;
        }

        const promises = this.listeners.values().map(async (listener) => {
            try {
                await listener.onHmr(update);
            } catch (error) {
                this.logger.error(`Error handling HMR update in ${paint.sky.bold(listener.constructor.name)}`, error);
            }
        });

        await Promise.all(promises);
        this.channel.send('seedcord:hmr-applied', {});
    }
}
