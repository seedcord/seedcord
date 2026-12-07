import { context, diag, DiagLogLevel, logs, metrics, trace } from '@opentelemetry/api';
import { registerInstrumentations } from '@opentelemetry/instrumentation';
import { RuntimeNodeInstrumentation } from '@opentelemetry/instrumentation-runtime-node';
import { ShutdownPhase } from '@seedcord/core';
import { Plugin } from '@seedcord/core/plugin';
import { paint } from '@seedcord/errors';

import { BusBridge } from './busBridge';
import { DispatchSpans } from './dispatchSpans';
import { SCOPE } from './names';
import { startSignals } from './providers';
import { countRestRequests } from './restMetrics';
import { registerRestInstrumentation } from './restSpans';
import { type TraceHelper, traceMember } from './trace';

import type { OtelOptions } from './types/Otel';
import type { LoggerProvider } from '@opentelemetry/sdk-logs';
import type { MeterProvider } from '@opentelemetry/sdk-metrics';
import type { TracerProvider } from '@opentelemetry/sdk-trace';
import type { CoreBase, DispatchEvent, DispatchOrigin, DispatchResult, EventDispatchResult } from '@seedcord/core';

// 5s because seedcord's default dispose window is 10s and other plugins flush too
const FLUSH_GIVE_UP_MS = 5 * 1000;

interface FlushDeadline {
    readonly expires: Promise<boolean>;
    cancel(): void;
}

function giveUpAfter(ms: number): FlushDeadline {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const expires = new Promise<boolean>((resolve) => {
        timer = setTimeout(() => resolve(true), ms);
    });
    return {
        expires,
        // the timer must not hold the process open after a flush that finished in time
        cancel: () => clearTimeout(timer)
    };
}

/**
 * Sends seedcord's traces, metrics, and logs to an OpenTelemetry backend, on the server runtime.
 *
 * For each signal, the plugin reuses a provider that something else already registered, like Sentry's
 * tracer provider, and starts one only where none exists. It shuts down only what it started.
 *
 * Spans and records export over OTLP when `endpoint` is set here or through otel's
 * `OTEL_EXPORTER_OTLP_*_ENDPOINT` env vars, and write to the console otherwise. Each signal can also
 * go to its own backend through `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT`, `_METRICS_ENDPOINT`, and
 * `_LOGS_ENDPOINT`.
 *
 * @example
 * ```ts
 * seedcord.attach('otel', Otel, { endpoint: 'http://localhost:4318' });
 * ```
 */
export class Otel<CoreType extends CoreBase = CoreBase> extends Plugin<
    { transport: 'any'; runtime: 'server' },
    CoreType
> {
    public static readonly id = '@seedcord/plugin-otel';

    #ownedTracer: TracerProvider | undefined;
    #ownedMeter: MeterProvider | undefined;
    #ownedLogger: LoggerProvider | undefined;
    #ownedContextManager = false;
    #dispatchSpans: DispatchSpans | undefined;
    #stopInstrumentations: (() => void) | undefined;
    #stopRestMetrics: (() => void) | undefined;
    #bridge: BusBridge | undefined;

    /** The options that attached this plugin. A subclass reads its switches. */
    protected readonly options: OtelOptions;

    public constructor(host: CoreBase, options: OtelOptions = {}) {
        // Drain: handlers still running settle their spans before the plugin flushes
        super(host, { runtime: 'server', dispose: { phase: ShutdownPhase.Drain } });

        if (options.endpoint !== undefined) {
            const endpoint = URL.parse(options.endpoint);
            if (endpoint === null || (endpoint.protocol !== 'http:' && endpoint.protocol !== 'https:')) {
                this.rejectOptions(
                    `endpoint is ${paint.sky(`'${options.endpoint}'`)}. OTLP over HTTP needs an http or https URL`
                );
            }
        }

        this.options = options;
    }

    /** Starts a provider for each signal that doesn't have one registered, and the plugin's instruments. */
    public override init(): void {
        const signals = startSignals({
            endpoint: this.options.endpoint,
            sdkConfig: this.options.sdkConfig,
            traces: this.options.traces,
            metrics: this.options.metrics
        });
        this.#ownedTracer = signals.tracer;
        this.#ownedMeter = signals.meter;
        this.#ownedLogger = signals.logger;
        this.#ownedContextManager = signals.contextManager;

        if (this.options.traces !== false) {
            // gateway's Core exposes `bot`, and its dispatch spans start as roots
            this.#dispatchSpans = new DispatchSpans(trace.getTracer(SCOPE), this.options, 'bot' in this.core);
            // once per process: the preload entry may have registered it before the bot loaded
            this.#stopInstrumentations = registerRestInstrumentation() ?? undefined;
        }
        if (this.options.metrics !== false) {
            this.#stopRestMetrics = countRestRequests(metrics.getMeter(SCOPE), this.core.rest);
            // reads perf_hooks without patching anything, and reports alongside the plugin's instruments
            const stopRuntime = registerInstrumentations({ instrumentations: [new RuntimeNodeInstrumentation()] });
            const stopRest = this.#stopInstrumentations;
            this.#stopInstrumentations =
                stopRest === undefined
                    ? stopRuntime
                    : () => {
                          stopRest();
                          stopRuntime();
                      };
        }
        if (this.options.traces !== false || this.options.metrics !== false) {
            this.#bridge = new BusBridge(this.core.bus, {
                meter: this.options.metrics === false ? undefined : metrics.getMeter(SCOPE),
                traces: this.options.traces !== false,
                userData: this.options.userData
            });
            this.#bridge.start();
        }
        this.#wireDiag();
        this.logger.info([signals.status.trace, signals.status.metrics, signals.status.logs].join(', '));
    }

    /** The `this.trace` member every handler reads. Both its calls look up the active span. */
    public override readonly dispatchMembers = {
        trace: (_origin: DispatchOrigin): TraceHelper => traceMember()
    };

    /**
     * Wraps each dispatch in a span, and each phase inside it in a child span. Traces off, a filtered
     * dispatch, and autocomplete without the opt-in skip the spans entirely.
     */
    public override async aroundDispatch(
        event: DispatchEvent,
        next: () => Promise<DispatchResult | EventDispatchResult>
    ): Promise<void> {
        if (this.#dispatchSpans === undefined) {
            await next();
            return;
        }
        await this.#dispatchSpans.around(event, next);
    }

    /** Flushes and stops what the plugin started, inside the shutdown window. */
    public override async dispose(): Promise<void> {
        const ownedTracer = this.#ownedTracer;
        const ownedMeter = this.#ownedMeter;
        const ownedLogger = this.#ownedLogger;
        // cleared before the flush: a second dispose then runs without waiting
        this.#ownedTracer = undefined;
        this.#ownedMeter = undefined;
        this.#ownedLogger = undefined;

        const stopping = Promise.allSettled([ownedTracer?.shutdown(), ownedMeter?.shutdown(), ownedLogger?.shutdown()]);
        const deadline = giveUpAfter(FLUSH_GIVE_UP_MS);
        const timedOut = await Promise.race([stopping.then(() => false), deadline.expires]);
        deadline.cancel();
        if (timedOut) {
            this.logger.warn('flushing did not finish within 5s, some telemetry may be lost');
        } else {
            for (const result of await stopping) {
                if (result.status === 'rejected') this.logger.warn('a provider failed to flush', result.reason);
            }
        }

        // unregister only what the plugin registered. a reused provider keeps serving the bot
        if (ownedTracer !== undefined) trace.disable();
        if (ownedMeter !== undefined) metrics.disable();
        if (ownedLogger !== undefined) logs.disable();
        if (this.#ownedContextManager) {
            context.disable();
            this.#ownedContextManager = false;
        }
        this.#stopInstrumentations?.();
        this.#stopRestMetrics?.();
        this.#bridge?.stop();
        diag.disable();
    }

    // wired after the registration attempts: a reuse then doesn't log otel's duplicate-registration error
    #wireDiag(): void {
        diag.setLogger(
            {
                verbose: () => undefined,
                debug: () => undefined,
                info: (message: string, ...args: unknown[]) => this.logger.info(message, ...args),
                warn: (message: string, ...args: unknown[]) => this.logger.warn(message, ...args),
                error: (message: string, ...args: unknown[]) => this.logger.error(message, ...args)
            },
            DiagLogLevel.INFO
        );
    }
}
