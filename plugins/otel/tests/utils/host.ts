import { EventEmitter } from 'node:events';

import { context, diag, logs, metrics, trace } from '@opentelemetry/api';
import { PluginHost } from '@seedcord/core/plugin';
import { LoggerChannelRegistry } from '@seedcord/logger';
import { HostReader } from '@seedcord/types/internal';

import { Otel } from '#src/Otel';

import type { OtelOptions } from '#src/types/Otel';
import type { CoreBase } from '@seedcord/core';
import type { AnyInteractionReader } from '@seedcord/core/internal';
import type { LogLevel } from '@seedcord/types';

// the plugin reads these to pick its exporters; each test starts without them
const OTEL_ENV_VARS = [
    'OTEL_EXPORTER_OTLP_ENDPOINT',
    'OTEL_EXPORTER_OTLP_TRACES_ENDPOINT',
    'OTEL_EXPORTER_OTLP_METRICS_ENDPOINT',
    'OTEL_EXPORTER_OTLP_LOGS_ENDPOINT',
    'OTEL_SERVICE_NAME',
    'OTEL_RESOURCE_ATTRIBUTES'
] as const;

/** Resets otel's globals and env so each test starts from an empty registry. */
export function resetOtel(): void {
    trace.disable();
    metrics.disable();
    context.disable();
    logs.disable();
    diag.disable();
    for (const name of OTEL_ENV_VARS) process.env[name] = undefined;
}

export class TestHost extends PluginHost<'gateway', 'server'> {
    // justified: nothing under test reads these
    public readonly config = {} as CoreBase['config'];
    // justified: nothing under test makes a request. the counter tests emit the events discord.js emits
    public readonly rest = new EventEmitter() as CoreBase['rest'];
    public readonly applicationId = 'app';
    public readonly url = new URL('https://bot.test/');
    // justified: nothing under test dispatches an interaction
    public readonly [HostReader] = {} as AnyInteractionReader;

    public constructor() {
        PluginHost.release();
        super('gateway', 'server', undefined);
    }
}

export interface Booted extends AsyncDisposable {
    readonly host: TestHost;
    readonly otel: Otel;
}

/** A bot that hasn't logged in yet, on the host of your choosing. */
export function bootOn(Host: new () => TestHost, options: OtelOptions = {}): Booted {
    const host = new Host();
    const bot = host.attach('otel', Otel, options);
    bot.otel.init();
    return { host, otel: bot.otel, [Symbol.asyncDispose]: () => bot.otel.dispose() };
}

/** A bot that hasn't logged in yet. */
export function boot(options: OtelOptions = {}): Booted {
    return bootOn(TestHost, options);
}

export interface CapturedLogs extends Disposable {
    at(level: LogLevel): string[];
}

// mutes the console until disposed
export function captureLogs(): CapturedLogs {
    const records: { level: LogLevel; message: string }[] = [];
    const sink = LoggerChannelRegistry.instance.installSink(
        { kind: 'capture', onLog: (record) => records.push(record) },
        { muteConsole: true }
    );

    return {
        at: (level) => records.filter((record) => record.level === level).map((record) => record.message),
        [Symbol.dispose]: () => {
            sink[Symbol.dispose]();
        }
    };
}
