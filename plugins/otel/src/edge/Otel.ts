import { edgePlatform } from '#src/edge/edgePlatform';
import { OtelPlugin } from '#src/plugin/OtelPlugin';

import type { OtelOptions } from '#src/plugin/OtelOptions';
import type { CoreBase } from '@seedcord/core';

/**
 * Sends your Workers bot's traces, metrics, and logs to an OpenTelemetry backend over OTLP. Each dispatch
 * becomes a span with a child span for each step. Discord REST calls, kv calls, web requests,
 * and plugin work get spans of their own. The plugin exports through `waitUntil` once each request or piece of
 * plugin work ends.
 *
 * For each signal, the plugin uses a provider if something else registered one first. It starts a provider only
 * for a signal that doesn't have one. On dispose, it stops only the providers it started.
 *
 * @example
 * ```ts
 * seedcord.attach('otel', Otel, { endpoint: 'https://otlp.example.com' });
 * ```
 */
export class Otel extends OtelPlugin {
    public constructor(host: CoreBase, options?: OtelOptions) {
        super(host, edgePlatform, options);
    }
}
