import {
    CommandRegistry,
    EventDispatcher,
    readBotToken,
    seedcordKv,
    SubscriberLoader,
    waitForRestCalls,
    WebhookEventSource,
    WebhookReceiver
} from '@seedcord/core/internal';
import { SeedcordErrorCode } from '@seedcord/errors';
import { SeedcordError } from '@seedcord/errors/internal';

import { HttpEvents } from '#src/dispatch/HttpEvents';
import { InteractionDispatcher } from '#src/dispatch/InteractionDispatcher';
import { routesOf } from '#src/dispatch/resolve';
import { InteractionEngine } from '#src/InteractionEngine';

import type { HttpLens } from '#handlers/HttpLens';
import type { HttpConfig } from '#interfaces/Config';
import type { Core } from '#interfaces/Core';
import type { REST } from '@discordjs/rest';
import type { BotToken } from '@seedcord/errors/internal';

// the host already admitted the request that carried the event. The dispatcher runs every event in it
const ADMIT_ALL = { admit: <Result>(work: () => Promise<Result>): Promise<Result> => work() };

export class InteractionsService {
    public readonly rest: REST;
    public readonly subscribers: SubscriberLoader;
    public readonly interactions: InteractionDispatcher;
    public readonly events: EventDispatcher<HttpLens>;
    public readonly commands: CommandRegistry;

    private token?: BotToken;
    private built?: { readonly engine: InteractionEngine; readonly receiver: WebhookReceiver };
    private readonly interactionsConfig: HttpConfig['bot']['interactions'];
    private readonly webhookEvents = new WebhookEventSource();

    constructor(
        private readonly host: Core,
        config: HttpConfig,
        rest: REST
    ) {
        this.rest = waitForRestCalls(rest);
        this.subscribers = new SubscriberLoader(host.bus, config.subscribers, host);

        const { interactions } = config.bot;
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

    public get engine(): InteractionEngine {
        return this.prepared.engine;
    }

    // undefined until prepareEngine() runs. The host routes a webhook event here only after that
    public get receiver(): WebhookReceiver | undefined {
        return this.built?.receiver;
    }

    private get prepared(): NonNullable<typeof this.built> {
        if (!this.built) throw new SeedcordError(SeedcordErrorCode.CoreFetchBeforeStart);
        return this.built;
    }

    public prepareEngine(publicKey: string): void {
        const { maps, middlewares } = this.interactions;
        this.built ??= {
            engine: new InteractionEngine(this.host, routesOf(maps, this.interactionsConfig), middlewares, publicKey),
            receiver: new WebhookReceiver(publicKey, seedcordKv(this.host.kv.driver), this.webhookEvents)
        };
    }
}
