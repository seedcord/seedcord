import { OtelPlugin } from '#src/plugin/OtelPlugin';
import { serverPlatform } from '#src/server/serverPlatform';

import type { OtelOptions } from '#src/plugin/OtelOptions';
import type { CoreBase } from '@seedcord/core';

/**
 * Sends your bot's traces, metrics, and logs to an OpenTelemetry backend over OTLP. Each dispatch becomes a
 * span with a child span for each step. Discord REST calls, kv calls, web requests, and plugin
 * work also get spans.
 *
 * For each signal, the plugin uses a provider if something else registered one first, like Sentry's tracer
 * provider. It starts a provider only for a signal that doesn't have one. On dispose, it stops only the
 * providers it started.
 *
 * @example
 * ```ts
 * seedcord.attach('otel', Otel, { endpoint: 'http://localhost:4318' });
 * ```
 */
export class Otel extends OtelPlugin {
    public constructor(host: CoreBase, options?: OtelOptions) {
        super(host, serverPlatform, options);
    }
}
