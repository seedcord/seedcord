import { Converters, Envapter } from 'envapt';

import type { Resource } from '@opentelemetry/resources';
import type { LoggerProviderOptions } from '@opentelemetry/sdk-logs';
import type { MeterProviderOptions } from '@opentelemetry/sdk-metrics';
import type { TracerProviderOptions } from '@opentelemetry/sdk-trace';
import type { DispatchEvent } from '@seedcord/core/plugin';
import type { ExtractStrict } from 'type-fest';

/**
 * The plugin passes these settings to the providers that it starts, with one section for each signal. Pass your
 * own processor or reader to replace the plugin's default exporter for that signal. Views, samplers, and limits
 * keep the SDK's defaults unless you set them here.
 */
export interface OtelSdkConfig {
    traces?: TracerProviderOptions;
    metrics?: MeterProviderOptions;
    /**
     * Don't use `ConsoleLogRecordExporter` here together with `OtelLogSink`. Each printed record would become a new
     * one because seedcord turns console output into log lines.
     */
    logs?: LoggerProviderOptions;
    /**
     * Every provider gets this resource unless its own section sets one. Its attributes replace the
     * same keys from `OTEL_RESOURCE_ATTRIBUTES`.
     */
    resource?: Resource;
}

/** User and guild ids that the plugin can add to exception records. Each one is off until you turn it on. */
export interface OtelUserData {
    /** Adds the user's id as `discord.user.id`. */
    userIds?: boolean;
    /** Adds the guild's id as `discord.guild.id`. */
    guildIds?: boolean;
}

export interface OtelOptions {
    /**
     * `false` turns traces off. The plugin then doesn't start a tracer provider or write spans of its own.
     * `this.trace.record()` still writes to a tracer provider that your own SDK registered.
     *
     * @defaultValue true
     */
    traces?: boolean;
    /**
     * `false` turns metrics off. The plugin then doesn't start a meter provider or report metrics.
     *
     * @defaultValue true
     */
    metrics?: boolean;
    /**
     * `false` turns logs off. The plugin then doesn't start a logger provider or write exception records. An error
     * appears only as an `ERROR` span. Use it with a backend that doesn't store logs.
     *
     * @defaultValue true
     */
    logs?: boolean;
    /**
     * The base address of your OTLP collector, like `http://localhost:4318`. The plugin adds `v1/traces`,
     * `v1/metrics`, and `v1/logs` to it. A signal's own env var, like `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT`,
     * takes priority over this. If you leave this out, the plugin reads `OTEL_EXPORTER_OTLP_ENDPOINT`. If none
     * of them is set, the plugin writes traces and metrics to the console and doesn't export logs.
     */
    endpoint?: string;
    /**
     * The plugin passes this to the providers it starts. It doesn't change a provider that Sentry or your own
     * SDK registered.
     */
    sdkConfig?: OtelSdkConfig;
    /**
     * Return `true` to skip the spans for a dispatch, its steps, and the REST and kv calls inside it. The plugin
     * calls it once per dispatch. Metrics still count a skipped dispatch.
     *
     * @example
     * ```ts
     * skip: (dispatch) => dispatch.routeId === 'slash:ping'
     * ```
     */
    skip?: (dispatch: DispatchEvent['dispatch']) => boolean;
    /**
     * `true` gives autocomplete dispatches spans too. They're off by default because Discord sends an
     * autocomplete interaction as the user types.
     *
     * @defaultValue false
     */
    autocomplete?: boolean;
    /** Turns on user and guild ids in exception records. Both are off by default. */
    userData?: OtelUserData;
}

// attach() rejects these with the preload because its providers are already running by then
export const PROVIDER_OPTIONS = [
    'endpoint',
    'sdkConfig',
    'traces',
    'metrics',
    'logs'
] as const satisfies readonly (keyof OtelOptions)[];

export type ProviderOptions = Pick<OtelOptions, (typeof PROVIDER_OPTIONS)[number]>;

export type Switch = ExtractStrict<keyof OtelOptions, 'traces' | 'metrics' | 'logs'>;

export function isOn(options: Pick<OtelOptions, Switch>, signal: Switch): boolean {
    return !Envapter.getAs('OTEL_SDK_DISABLED', Converters.Boolean, false) && options[signal] !== false;
}
