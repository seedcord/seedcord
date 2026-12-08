import { edgePlatform } from '#src/edge/edgePlatform';
import { OtelPlugin } from '#src/plugin/OtelPlugin';

/**
 * Sends your Workers bot's traces, metrics, and logs to an OpenTelemetry backend over OTLP. Each dispatch
 * becomes a span with a child span for each step. The plugin exports at the end of each dispatch through
 * `waitUntil`. It doesn't trace Discord REST calls on Workers.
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
    protected override readonly platform = edgePlatform;
}
