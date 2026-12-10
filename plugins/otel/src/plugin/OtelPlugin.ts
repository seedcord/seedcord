import { logs, metrics, trace } from '@opentelemetry/api';
import { Plugin } from '@seedcord/core/plugin';
import { paint, SeedcordErrorCode } from '@seedcord/errors';
import { SeedcordError } from '@seedcord/errors/internal';
import { webUrl } from '@seedcord/utils/internal/http';

import { BusBridge } from '#src/bus/BusBridge';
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
import type { DiagLogger, Meter } from '@opentelemetry/api';
import type { CoreBase } from '@seedcord/core';
import type { DispatchEvent } from '@seedcord/core/plugin';
import type { Logger } from '@seedcord/logger';

export interface Platform {
    readonly providers: ProviderDefaults;
    readonly restSpans: (api: string, traces: boolean) => Disposable;
    readonly restRequests: (meter: Meter, rest: CoreBase['rest']) => Disposable;
    // flushes on workerd because it doesn't run timers between requests
    readonly flushAfterWork: (signals: Signals) => void;
}

interface Running {
    readonly stack: AsyncDisposableStack;
    readonly signals: Signals;
    readonly spans: DispatchSpans | undefined;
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
        // passing true is allowed because the preload already starts traces and metrics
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
            if (traces || metricsOn) stack.use(this.platform.restSpans(api, traces));
        } else {
            // dispose only flushes these because seedcord dev runs the preload once per process
            signals = preloaded.signals;
            stack.defer(() => signals.flush());
            preloaded.rest.addApiOrigin(api);
        }
        signals.reportTo(diagLoggerOf(this.logger));

        const gateway = isGatewayCore(core);
        const meter = metricsOn ? metrics.getMeter(SCOPE) : undefined;
        const logger = isOn(options, 'logs') ? logs.getLogger(SCOPE) : undefined;
        stack.use(
            new BusBridge(core.bus, { meter, logger }, options.userData, () => this.platform.flushAfterWork(signals))
        );
        if (meter !== undefined) {
            stack.use(this.platform.restRequests(meter, core.rest));
            if (gateway) stack.use(new GatewayGauges(meter, core.bot.client));
        }

        const spans = traces ? new DispatchSpans(trace.getTracer(SCOPE), options, gateway) : undefined;

        this.#running = { stack, signals, spans };
    }

    public override async aroundDispatch(event: DispatchEvent, next: Next): Promise<void> {
        const running = this.#runningOr('aroundDispatch');
        try {
            await (running.spans?.around(event, next) ?? next());
        } finally {
            if (event.phase === 'dispatch') this.platform.flushAfterWork(running.signals);
        }
    }

    public override async dispose(): Promise<void> {
        const running = this.#runningOr('dispose');
        this.#running = undefined;
        await running.stack.disposeAsync();
    }

    #runningOr(member: string): Running {
        if (this.#running === undefined) {
            throw new SeedcordError(SeedcordErrorCode.PluginNotReady, [this.constructor.name, member]);
        }
        return this.#running;
    }
}
