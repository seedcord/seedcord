import { CommandRegistry, readBotToken, SubscriberLoader, waitForRestCalls } from '@seedcord/core/internal';
import { SeedcordErrorCode } from '@seedcord/errors';
import { SeedcordError } from '@seedcord/errors/internal';

import { InteractionDispatcher } from '#src/dispatch/InteractionDispatcher';
import { routesOf } from '#src/dispatch/resolve';
import { InteractionEngine } from '#src/InteractionEngine';

import type { HttpConfig } from '#interfaces/Config';
import type { Core } from '#interfaces/Core';
import type { REST } from '@discordjs/rest';
import type { BotToken } from '@seedcord/errors/internal';

export class InteractionsService {
    public readonly rest: REST;
    public readonly subscribers: SubscriberLoader;
    public readonly interactions: InteractionDispatcher;
    public readonly commands: CommandRegistry;

    private token?: BotToken;
    private builtEngine?: InteractionEngine;
    private readonly interactionsConfig: HttpConfig['bot']['interactions'];

    constructor(
        private readonly host: Core,
        config: HttpConfig,
        rest: REST
    ) {
        this.rest = waitForRestCalls(rest);
        this.subscribers = new SubscriberLoader(host.bus, config.subscribers.path, host);

        const { interactions } = config.bot;
        this.interactions = new InteractionDispatcher(host, interactions.path, interactions.middlewares);
        this.interactionsConfig = interactions;
        this.commands = new CommandRegistry(host);
    }

    public get applicationId(): string {
        if (!this.token) throw new SeedcordError(SeedcordErrorCode.CoreApplicationUnavailable);
        return this.token.applicationId;
    }

    public authenticate(): void {
        this.token = readBotToken();
        this.rest.setToken(this.token.value);
    }

    public get engine(): InteractionEngine {
        if (!this.builtEngine) throw new SeedcordError(SeedcordErrorCode.CoreFetchBeforeStart);
        return this.builtEngine;
    }

    public prepareEngine(publicKey: string): void {
        const { maps, middlewares } = this.interactions;
        this.builtEngine ??= new InteractionEngine(
            this.host,
            routesOf(maps, this.interactionsConfig),
            middlewares,
            publicKey
        );
    }
}
