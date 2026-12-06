import type { Resource } from '@opentelemetry/resources';
import type { LoggerProviderOptions } from '@opentelemetry/sdk-logs';
import type { MeterProviderOptions } from '@opentelemetry/sdk-metrics';
import type { TracerProviderOptions } from '@opentelemetry/sdk-trace';
import type { InteractionKind } from '@seedcord/core';

/**
 * SDK settings the plugin passes to otel's provider constructors unchanged, per signal. A processor
 * or reader given here replaces the plugin's defaults for that signal. A bot's own exporters then
 * take over that pipeline. Views and samplers ride along to the SDK.
 */
export interface OtelSdkConfig {
    /** Passed to the tracer provider the plugin starts when traces are on. */
    trace?: TracerProviderOptions;
    /** Passed to the meter provider the plugin starts when metrics are on. */
    metrics?: MeterProviderOptions;
    /** Passed to the logger provider the plugin starts. */
    logs?: LoggerProviderOptions;
    /** One resource for every provider the plugin starts. A per-signal `resource` beats it. */
    resource?: Resource;
}

/**
 * What {@link OtelOptions.filter} reads on a dispatch. Return `true` to skip the spans it matches.
 * Metrics still count those dispatches.
 */
export interface OtelFilterEvent {
    /** The interaction kind, or `event` on a gateway event. */
    readonly kind: `${InteractionKind}` | 'event';
    /** The route that the dispatch runs, like `slash:ban` or `event:messageCreate`. */
    readonly routeId: string;
}

/** Which user-provided values the plugin puts on spans and log records. Each is off unless turned on. */
export interface OtelUserData {
    /** Put user ids on spans and records, like `discord.user.id`. */
    userIds?: boolean;
    /** Put guild ids on spans and records, like `discord.guild.id`. */
    guildIds?: boolean;
    /** Put slash command option values the user typed on spans and records. */
    optionValues?: boolean;
}

/**
 * Options for the OpenTelemetry plugin. Turning one signal off leaves the other two running. Each
 * signal runs on its own.
 */
export interface OtelOptions {
    /**
     * Turn traces off. Spans from seedcord stop, and a tracer provider the plugin would have started
     * is never registered.
     *
     * @defaultValue true
     */
    traces?: boolean;
    /**
     * Turn metrics off. The plugin's instruments stop, and a meter provider the plugin would have
     * started is never registered.
     *
     * @defaultValue true
     */
    metrics?: boolean;
    /**
     * One OTLP endpoint for every signal, used the way `OTEL_EXPORTER_OTLP_ENDPOINT` is: the plugin
     * appends each signal's path, `/v1/traces`, `/v1/metrics`, and `/v1/logs`. Each signal can also
     * go to its own backend through `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT`, `_METRICS_ENDPOINT`, and
     * `_LOGS_ENDPOINT`. Each signal writes to the console unless you set an endpoint here or in the
     * environment.
     */
    endpoint?: string;
    /** Extra SDK settings, per signal. */
    sdkConfig?: OtelSdkConfig;
    /**
     * Skip the spans for the dispatches it matches. Metrics still count them.
     *
     * @example
     * ```ts
     * filter: (dispatch) => dispatch.kind === 'autocomplete'
     * ```
     */
    filter?: (dispatch: OtelFilterEvent) => boolean;
    /**
     * Autocomplete dispatches don't get spans unless you turn this on. Discord sends one autocomplete
     * interaction per keystroke.
     *
     * @defaultValue false
     */
    autocomplete?: boolean;
    /** Which user-provided values reach spans and records. Each is off unless turned on. */
    userData?: OtelUserData;
}
