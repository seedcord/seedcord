import {
    COMMAND_DEPLOY_TIMEOUT_MS,
    CommandRegistry,
    EventDispatcher,
    getDevChannel,
    publicKeyOf,
    readBotToken,
    WebhookEventSource,
    WebhookReceiver
} from '@seedcord/core/internal';
import {
    DRAIN_TASK_TIMEOUT_MS,
    DRAIN_WINDOW_MS,
    InFlight,
    ShutdownPhase,
    StartupPhase
} from '@seedcord/core/node/internal';
import { SeedcordErrorCode, paint } from '@seedcord/errors';
import { SeedcordError } from '@seedcord/errors/internal';
import { Logger } from '@seedcord/logger';
import { HostSeedcordKv } from '@seedcord/types/internal';
import { Client, Events } from 'discord.js';

import { GatewayEvents } from '#bControllers/GatewayEvents';
import { InteractionDispatcher } from '#bControllers/InteractionDispatcher';
import { assertGuildsIntent } from '#miscellaneous/assertGuildsIntent';

import { EmojiInjector } from './injectors/EmojiInjector';

import type { GatewayLens } from '#handlers/GatewayLens';
import type { Core } from '#interfaces/Core';
import type { Kv } from '@seedcord/core';
import type { HmrManager } from '@seedcord/core/internal';
import type { HmrAware, HmrUpdateEvent } from '@seedcord/types';
import type { BitFieldResolvable, GatewayIntentsString } from 'discord.js';

const UNBIND_TIMEOUT_MS = 2000;
const LOGOUT_TIMEOUT_MS = 2000;

const loggerSlot = Symbol('seedcord:bot:logger');
const controllersSlot = Symbol('seedcord:bot:controllers');

interface Controllers {
    readonly interactions: InteractionDispatcher;
    readonly events: EventDispatcher<GatewayLens>;
    readonly commandRegistry: CommandRegistry;
    // the web server skips the webhook route while this is undefined
    readonly webhookReceiver: WebhookReceiver | undefined;
}

/**
 * The Discord client and its controllers. Access it through `core.bot`.
 */
export class Bot implements HmrAware {
    public get botToken(): string {
        return readBotToken().value;
    }

    readonly #logger = new Logger('Bot', { channel: 'bot' });

    /** @internal */
    readonly [loggerSlot]: Logger = this.#logger;
    readonly #inFlight = new InFlight(this.#logger, 'Dispatch');
    #isInitialized = false;
    readonly #readyToDeploy = Promise.withResolvers<boolean>();

    readonly #intents: BitFieldResolvable<GatewayIntentsString, number>;
    readonly #client: Client;
    readonly #emojiInjector: EmojiInjector;
    readonly #interactions: InteractionDispatcher;
    readonly #events: EventDispatcher<GatewayLens>;
    readonly #commandRegistry: CommandRegistry;
    readonly #webhooks = new WebhookEventSource();
    readonly #seedcordKv: Kv;
    #receiver?: WebhookReceiver | undefined;
    #loggedIn = false;

    /** @internal */
    public async onHmr(event: HmrUpdateEvent): Promise<void> {
        const typesBefore = this.#webhooks.types.length;
        await this.#interactions.onHmr(event);
        await this.#events.onHmr(event);
        await this.#commandRegistry.onHmr(event);
        // the first webhook handler needs a restart because only startup builds the receiver and the tunnel.
        // typesBefore === 0 sends the notice for that first handler only, otherwise every later save shows the same prompt again
        if (this.#loggedIn && typesBefore === 0 && this.#webhooks.hasListeners) {
            getDevChannel()?.send('seedcord:restart-required', { file: event.file });
        }
    }

    /** @internal */
    public pauseDuringReloads(hmr: HmrManager): void {
        hmr.pauseDuringReloads(this.#inFlight);
    }

    /** @internal */
    constructor(core: Core) {
        this.#intents = core.config.bot.clientOptions.intents;
        this.#client = new Client(core.config.bot.clientOptions);

        this.#interactions = new InteractionDispatcher(core, this.#inFlight);
        this.#events = new EventDispatcher(new GatewayEvents(core, this.#client, this.#webhooks), this.#inFlight);
        this.#seedcordKv = core[HostSeedcordKv];
        this.#commandRegistry = new CommandRegistry(core);

        this.#emojiInjector = new EmojiInjector(core);

        this.#registerStartupTasks(core);
        this.#registerShutdownTasks(core);
    }

    /** @internal */
    public get [controllersSlot](): Controllers {
        return {
            interactions: this.#interactions,
            events: this.#events,
            commandRegistry: this.#commandRegistry,
            webhookReceiver: this.#receiver
        };
    }

    /** @internal */
    public get applicationId(): string {
        const { application } = this.#client;
        if (!application) throw new SeedcordError(SeedcordErrorCode.CoreApplicationUnavailable);
        return application.id;
    }

    #registerStartupTasks(core: Core): void {
        core.startup.addTask(StartupPhase.Configuration, 'interactions-initialization', () =>
            this.#interactions.init()
        );
        core.startup.addTask(StartupPhase.Configuration, 'events-initialization', () => this.#events.init());

        core.startup.addTask(StartupPhase.Login, 'bot-initialization', async (signal) => {
            this.#logger.utils.initialization('Bot', 'start');
            await this.#init(signal);
            this.#logger.utils.initialization('Bot', 'end');
        });

        core.startup.addTask(
            StartupPhase.Login,
            'command-deploy',
            (signal) => this.#deployCommands(signal),
            COMMAND_DEPLOY_TIMEOUT_MS
        );

        core.startup.addTask(StartupPhase.Ready, 'start-dispatch', () => {
            this.#inFlight.open();
            return Promise.resolve();
        });
    }

    #registerShutdownTasks(core: Core): void {
        core.shutdown.addTask(
            ShutdownPhase.Unbind,
            'stop-dispatch',
            () => {
                this.#inFlight.close();
                return Promise.resolve();
            },
            UNBIND_TIMEOUT_MS
        );
        core.shutdown.addTask(
            ShutdownPhase.Drain,
            'drain-dispatch',
            () => this.#inFlight.drain(DRAIN_WINDOW_MS),
            DRAIN_TASK_TIMEOUT_MS
        );
        core.shutdown.addTask(ShutdownPhase.Logout, 'stop-bot', async () => await this.#stop(), LOGOUT_TIMEOUT_MS);
    }

    async #init(signal: AbortSignal): Promise<void> {
        if (this.#isInitialized) {
            return;
        }
        this.#isInitialized = true;
        signal.addEventListener('abort', () => this.#readyToDeploy.resolve(false), { once: true });

        try {
            await this.#login(this.botToken);
            await this.#emojiInjector.init();
            if (this.#webhooks.hasListeners) {
                const publicKey = await publicKeyOf(this.#client.rest);
                this.#receiver = new WebhookReceiver(publicKey, this.#seedcordKv, this.#webhooks);
            }
            this.#loggedIn = true;
        } catch (error) {
            this.#readyToDeploy.resolve(false);
            throw error;
        }
        this.#readyToDeploy.resolve(true);
    }

    async #deployCommands(signal: AbortSignal): Promise<void> {
        // bot-initialization reports why it failed
        if (!(await this.#readyToDeploy.promise)) return;

        await this.#commandRegistry.deploy(signal, {
            routes: this.#interactions,
            check: (commands) => assertGuildsIntent(this.#intents, commands)
        });
    }

    async #stop(): Promise<void> {
        this.#client.removeAllListeners();

        await this.#logout();
    }

    async #login(token: string): Promise<Bot> {
        const ready: PromiseWithResolvers<void> = Promise.withResolvers();
        this.#client.once(Events.ClientReady, () => ready.resolve());
        await Promise.all([this.#client.login(token), ready.promise]);
        this.#logger.info(`Logged in as ${paint.sky.bold(this.#client.user?.username)}!`);
        return this;
    }

    async #logout(): Promise<void> {
        await this.#client.destroy();
        this.#logger.info(paint.coral.bold('Logged out of Discord!'));
    }

    public get client(): Client {
        return this.#client;
    }
}

// the gateway integration tests call these off a live host
export function botLoggerOf(bot: Bot): Logger {
    return bot[loggerSlot];
}

export function interactionsOf(bot: Bot): InteractionDispatcher {
    return bot[controllersSlot].interactions;
}

export function eventsOf(bot: Bot): EventDispatcher<GatewayLens> {
    return bot[controllersSlot].events;
}

export function commandRegistryOf(bot: Bot): CommandRegistry {
    return bot[controllersSlot].commandRegistry;
}

export function webhookReceiverOf(bot: Bot): WebhookReceiver | undefined {
    return bot[controllersSlot].webhookReceiver;
}
