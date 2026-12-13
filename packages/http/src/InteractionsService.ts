import {
    CommandRegistry,
    EventDispatcher,
    readBotToken,
    SubscriberLoader,
    WebhookEventSource,
    WebhookReceiver,
    wrapRestCalls
} from '@seedcord/core/internal';
import { SeedcordErrorCode } from '@seedcord/errors';
import { SeedcordError } from '@seedcord/errors/internal';
import { HostSeedcordKv } from '@seedcord/types/internal';

import { HttpEvents } from '#src/dispatch/HttpEvents';
import { InteractionDispatcher } from '#src/dispatch/InteractionDispatcher';
import { routesOf } from '#src/dispatch/resolve';
import { InteractionEngine } from '#src/InteractionEngine';

import type { HttpLens } from '#handlers/HttpLens';
import type { HttpConfig } from '#interfaces/Config';
import type { Core } from '#interfaces/Core';
import type { REST } from '@discordjs/rest';
import type { DiscordAnswers } from '@seedcord/core/internal';
import type { BotToken } from '@seedcord/errors/internal';

// the web server's InFlight already tracks the request that carried the event, and shutdown waits on that request
const ADMIT_ALL = { admit: <Result>(work: () => Promise<Result>): Promise<Result> => work() };

export class InteractionsService {
    public readonly rest: REST;
    public readonly subscribers: SubscriberLoader;
    public readonly interactions: InteractionDispatcher;
    public readonly events: EventDispatcher<HttpLens>;
    public readonly commands: CommandRegistry;

    private token?: BotToken;
    private built?: { readonly engine: InteractionEngine; readonly receiver: WebhookReceiver };
    private readonly interactionsConfig: NonNullable<HttpConfig['bot']['interactions']>;
    private readonly webhookEvents = new WebhookEventSource();

    constructor(
        private readonly host: Core,
        config: HttpConfig,
        rest: REST
    ) {
        this.rest = wrapRestCalls(host, rest);
        this.subscribers = new SubscriberLoader(host.bus, config.subscribers, host);

        const { interactions = {} } = config.bot;
        this.interactions = new InteractionDispatcher(host, interactions.path, interactions.middlewares);
        this.interactionsConfig = interactions;
        this.events = new EventDispatcher(new HttpEvents(host, this.webhookEvents), ADMIT_ALL);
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

    public get answers(): DiscordAnswers {
        const { engine, receiver } = this.prepared;
        return { interactions: (request) => engine.handle(request), webhookEvents: receiver };
    }

    private get prepared(): NonNullable<typeof this.built> {
        if (!this.built) throw new SeedcordError(SeedcordErrorCode.CoreFetchBeforeStart);
        return this.built;
    }

    public prepareEngine(publicKey: string): void {
        const { maps, middlewares } = this.interactions;
        this.built ??= {
            engine: new InteractionEngine(this.host, routesOf(maps, this.interactionsConfig), middlewares, publicKey),
            receiver: new WebhookReceiver(publicKey, this.host[HostSeedcordKv], this.webhookEvents)
        };
    }
}
