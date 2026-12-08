import { OtelPlugin } from '#src/plugin/OtelPlugin';
import { serverPlatform } from '#src/server/serverPlatform';

/**
 * Sends your bot's traces, metrics, and logs to an OpenTelemetry backend over OTLP. Each dispatch becomes a
 * span with a child span for each step. On Node, each Discord REST call from a handler gets a span under its
 * step, with ids and tokens replaced. On Bun, the plugin can't trace REST calls because Bun sends them
 * through its own `fetch`.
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
    protected override readonly platform = serverPlatform;
}
