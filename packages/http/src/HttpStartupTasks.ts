import { StartupPhase } from '@seedcord/core';
import { COMMAND_DEPLOY_TIMEOUT_MS, publicKeyOf } from '@seedcord/core/internal';

import { EmojiInjector } from '#src/emojis/EmojiInjector';

import type { Core } from '#interfaces/Core';
import type { InteractionsService } from '#src/InteractionsService';
import type { HmrManager } from '@seedcord/core/internal';

// the startup tasks the node bot and the edge bot under seedcord dev share
export class HttpStartupTasks {
    private readonly emojis: EmojiInjector;

    public constructor(
        private readonly host: Core,
        private readonly service: InteractionsService
    ) {
        this.emojis = new EmojiInjector(host);
    }

    public registerHmr(hmr: HmrManager): void {
        this.host.startup.addTask(StartupPhase.Configuration, 'hmr-registration', () => {
            hmr.register(this.service.interactions);
            hmr.register(this.service.events);
            hmr.register(this.service.commands);
            hmr.register(this.service.subscribers);
            return Promise.resolve();
        });
    }

    // a deployed edge worker reads the key and ids seedcord build baked
    public addDiscordTasks(): void {
        const { startup } = this.host;
        startup.addTask(StartupPhase.Login, 'interactions-engine', async () => {
            this.service.prepareEngine(await publicKeyOf(this.service.rest));
        });

        startup.addTask(
            StartupPhase.Login,
            'command-deploy',
            async (signal) => {
                await this.emojis.init();
                await this.service.commands.deploy(signal, { routes: this.service.interactions });
            },
            COMMAND_DEPLOY_TIMEOUT_MS
        );
    }
}
