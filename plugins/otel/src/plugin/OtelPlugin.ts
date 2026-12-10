import { logs, metrics, trace } from '@opentelemetry/api';
import { Plugin } from '@seedcord/core/plugin';
import { paint, SeedcordErrorCode } from '@seedcord/errors';
import { SeedcordError } from '@seedcord/errors/internal';
import { webUrl } from '@seedcord/utils/internal/http';

import { BusBridge } from '#src/bus/BusBridge';
import { CallSignals } from '#src/calls/CallSignals';
import { DispatchSpans } from '#src/dispatch/DispatchSpans';
import { traceMember } from '#src/dispatch/record';
import { GatewayGauges, isGatewayCore } from '#src/gateway/GatewayGauges';
import { SCOPE } from '#src/plugin/names';
import { isOn, PROVIDER_OPTIONS } from '#src/plugin/OtelOptions';
import { currentPreloaded } from '#src/plugin/Preloaded';
import { Signals } from '#src/plugin/Signals';

import type { Next } from '#src/dispatch/DispatchSpans';
import type { TraceMember } from '#src/dispatch/record';
import type { OtelOptions } from '#src/plugin/OtelOptions';
import type { ProviderDefaults } from '#src/plugin/Signals';
import type { UndiciSignals } from '#src/undici/UndiciSpans';
import type { DiagLogger } from '@opentelemetry/api';
import type { CoreBase } from '@seedcord/core';
import type {
    DispatchEvent,
    KvEvent,
    RequestEvent,
    RequestResponse,
    RestEvent,
    RestResponse,
    WorkEvent
} from '@seedcord/core/plugin';
import type { Logger } from '@seedcord/logger';

export interface Platform {
    readonly providers: ProviderDefaults;
    readonly undiciSpans: (api: string, signals: UndiciSignals) => Disposable;
    // flushes on workerd because it doesn't run timers between requests
    readonly flushAfterWork: (signals: Signals) => void;
}

interface Running {
    readonly stack: AsyncDisposableStack;
    readonly signals: Signals;
    readonly spans: DispatchSpans | undefined;
    readonly calls: CallSignals | undefined;
}

function diagLoggerOf(logger: Pick<Logger, 'error' | 'warn' | 'info' | 'debug' | 'trace'>): DiagLogger {
    return {
        error: (message, ...args) => logger.error(message, ...args),
        warn: (message, ...args) => logger.warn(message, ...args),
        info: (message, ...args) => logger.info(message, ...args),
        debug: (message, ...args) => logger.debug(message, ...args),
        verbose: (message, ...args) => logger.trace(message, ...args)
    };
}

export abstract class OtelPlugin extends Plugin {
    /** The `this.trace` member that every handler gets. */
    public override readonly dispatchMembers = {
        trace: (): TraceMember => traceMember
    };

    protected abstract readonly platform: Platform;

    readonly #options: OtelOptions;
    #running: Running | undefined;

    public constructor(host: CoreBase, options: OtelOptions = {}) {
        super(host);
        if (options.endpoint !== undefined && webUrl(options.endpoint) === undefined) {
            this.rejectOptions(
                `${paint.sky('endpoint')} ${paint.sky(`'${options.endpoint}'`)} isn't an http or https URL. Pass one like ${paint.sky('http://localhost:4318')}`
            );
        }
        // true is fine because the preload already starts every signal
        const configured = PROVIDER_OPTIONS.filter((key) => options[key] !== undefined && options[key] !== true);
        if (configured.length > 0 && currentPreloaded() !== undefined) {
            this.rejectOptions(
                `The plugin can't apply ${configured.map((key) => paint.sky(key)).join(', ')} because ${paint.bold('@seedcord/plugin-otel/preload')} started the providers before the bot loaded. Remove ${paint.bold('@seedcord/plugin-otel/preload')} from ${paint.sky('preload')} in ${paint.sky('seedcord.config.ts')} to pass them. To set only the collector address, use ${paint.sky('OTEL_EXPORTER_OTLP_ENDPOINT')}`
            );
        }
        this.#options = options;
    }

    public override init(): void {
        const options = this.#options;
        const stack = new AsyncDisposableStack();
        const { core } = this;
        const { api } = core.rest.options;
        const traces = isOn(options, 'traces');
        const metricsOn = isOn(options, 'metrics');
        const preloaded = currentPreloaded();
        let signals: Signals;
        if (preloaded === undefined) {
            signals = stack.use(Signals.start(options, this.platform.providers));
            if (traces || metricsOn) stack.use(this.platform.undiciSpans(api, { traces, metrics: metricsOn }));
        } else {
            // dispose only flushes these because seedcord dev runs the preload once per process
            signals = preloaded.signals;
            stack.defer(() => signals.flush());
            preloaded.undici.skipOrigin(api);
        }
        signals.reportTo(diagLoggerOf(this.logger));

        const gateway = isGatewayCore(core);
        const meter = metricsOn ? metrics.getMeter(SCOPE) : undefined;
        const logger = isOn(options, 'logs') ? logs.getLogger(SCOPE) : undefined;
        stack.use(
            new BusBridge(core.bus, { meter, logger }, options.userData, () => this.platform.flushAfterWork(signals))
        );
        if (meter !== undefined && gateway) stack.use(new GatewayGauges(meter, core.bot.client));

        const tracer = traces ? trace.getTracer(SCOPE) : undefined;
        const spans = tracer && new DispatchSpans(tracer, options, gateway);
        const calls = tracer || meter ? new CallSignals(tracer, meter, api) : undefined;

        this.#running = { stack, signals, spans, calls };
    }

    public override async aroundDispatch(event: DispatchEvent, next: Next): Promise<void> {
        const running = this.#runningOr('aroundDispatch');
        try {
            await (running.spans?.around(event, next) ?? next());
        } finally {
            if (event.phase === 'dispatch') this.#flush();
        }
    }

    public override async aroundRest(event: RestEvent, next: () => Promise<RestResponse>): Promise<void> {
        await this.#aroundCall((calls) => calls.rest(event, next), next);
    }

    public override async aroundRequest(event: RequestEvent, next: () => Promise<RequestResponse>): Promise<void> {
        // a request with Discord's signature headers gets its spans and its flush from the dispatch
        if (event.discord !== undefined) {
            await next();
            return;
        }
        try {
            await this.#aroundCall((calls) => calls.request(event, next), next);
        } finally {
            this.#flush();
        }
    }

    public override async aroundKv(event: KvEvent, next: () => Promise<unknown>): Promise<void> {
        await this.#aroundCall((calls) => calls.kv(event, next), next);
    }

    public override async aroundWork(event: WorkEvent, next: () => Promise<unknown>): Promise<void> {
        try {
            await this.#aroundCall((calls) => calls.work(event, next), next);
        } finally {
            this.#flush();
        }
    }

    public override async dispose(): Promise<void> {
        const running = this.#runningOr('dispose');
        this.#running = undefined;
        await running.stack.disposeAsync();
    }

    // these hooks also run before init() and after dispose(), like for a webhook log posting during shutdown.
    // the call runs untraced then because a throw would fail it
    async #aroundCall(record: (calls: CallSignals) => Promise<void>, next: () => Promise<unknown>): Promise<void> {
        const calls = this.#running?.calls;
        if (calls === undefined) await next();
        else await record(calls);
    }

    #flush(): void {
        if (this.#running !== undefined) this.platform.flushAfterWork(this.#running.signals);
    }

    #runningOr(member: string): Running {
        if (this.#running === undefined) {
            throw new SeedcordError(SeedcordErrorCode.PluginNotReady, [this.constructor.name, member]);
        }
        return this.#running;
    }
}
