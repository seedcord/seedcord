<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://cdn.seedcord.org/assets/wordmark-dark.webp" />
    <img src="https://cdn.seedcord.org/assets/wordmark-light.webp" alt="seedcord" width="440" />
  </picture>
</div>

<div align="center">
  <h3>The whole Discord bot, typed end to end</h3>
  <a href="https://seedcord.org">Website</a> ·
  <a href="https://seedcord.org/guide">Guide</a> ·
  <a href="https://seedcord.org/docs">Reference</a> ·
  <a href="https://seedcord.org/chat/">Discord</a>
</div>

<br />

<div align="center">

[![npm](https://img.shields.io/npm/v/@seedcord/plugin-otel?style=flat-square&logo=npm&logoColor=c8341f&label=&labelColor=1f1f1f&color=c8341f)](https://www.npmjs.com/package/@seedcord/plugin-otel) [![node](https://img.shields.io/node/v/@seedcord/plugin-otel?style=flat-square&label=node&labelColor=1f1f1f&color=4d7d33)](https://nodejs.org) [![license](https://img.shields.io/npm/l/@seedcord/plugin-otel?style=flat-square&label=license&labelColor=1f1f1f&color=f8f6e8)](LICENSE)

</div>

## About

`@seedcord/plugin-otel` sends seedcord's traces, metrics, and logs to an OpenTelemetry backend, over OTLP. One install and an endpoint is the whole setup, and whatever reads OTLP works behind it: Jaeger, Grafana, Prometheus, Sentry.

Install it when your bot should show up in the tools your team already runs. It works with a gateway bot and with an http bot on your own server. On a Cloudflare Workers bot, attaching it is a compile error.

seedcord is in beta, so a minor version can break your bot. Each release's changelog says what changed and how to update.

## Installation

```sh
pnpm add @seedcord/plugin-otel
```

## Usage

Attach the plugin in `bot.ts` and give it your collector's address:

```ts
// bot.ts
import { Seedcord } from '@seedcord/gateway';
import { Otel } from '@seedcord/plugin-otel';
import { GatewayIntentBits } from 'discord.js';

export default new Seedcord({
    bot: {
        clientOptions: { intents: [GatewayIntentBits.Guilds] },
        interactions: { path: './handlers' },
        commands: { path: './commands' },
        events: { path: null }
    },
    subscribers: { path: null }
}).attach('otel', Otel, { endpoint: 'http://localhost:4318' });
```

The plugin starts a tracer, meter, and logger provider and exports each signal over OTLP, appending the signal's path to your endpoint. Each signal can also read its own address from `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT`, `_METRICS_ENDPOINT`, or `_LOGS_ENDPOINT`, and a signal writes to the console unless it finds an address here or in the environment.

The plugin reuses a provider that something else already registered. With `Sentry.init({ ..., enableOpenTelemetrySetup: true })`, it sends spans through Sentry's tracer provider and starts only the meter and logger providers.

Traces and metrics each turn off on their own, and the other signals keep running:

```ts
seedcord.attach('otel', Otel, { endpoint: 'http://localhost:4318', metrics: false });
```

Pass anything else through `sdkConfig`, one section per signal. A processor or reader you pass replaces the plugin's default for that signal, which is how your own exporter takes over. This one sends spans to a collector that needs a token:

```ts
import { BatchSpanProcessor } from '@opentelemetry/sdk-trace';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';

seedcord.attach('otel', Otel, {
    sdkConfig: {
        trace: {
            spanProcessors: [
                new BatchSpanProcessor({
                    exporter: new OTLPTraceExporter({
                        url: 'https://collector.example.com/v1/traces',
                        headers: { Authorization: 'Bearer <token>' }
                    })
                })
            ]
        }
    }
});
```

## Traces and spans

Every dispatch becomes a span named by its route, and each step of the dispatch nests under it. On gateway the span starts its own trace, and on http it nests under the incoming request's span when one is active. REST calls get their own spans through undici, named by route template with Discord's ids and tokens redacted before anything can see them. A failed dispatch ends with status `ERROR`, and the plugin writes the exception as a log record tied to the span.

Autocomplete dispatches skip the spans unless you pass `autocomplete: true` because Discord sends one autocomplete interaction per keystroke. A `filter` that takes the kind and route skips the spans it matches.

Inside a handler, `this.trace` wraps your own work in a child span, and `getMeter()` and `getTracer()` return the meter and tracer that the plugin's own telemetry uses:

```ts
export class Ban {
    @Slash('ban')
    public async execute(): Promise<void> {
        // a child span of the dispatch, with the error recorded if it throws
        await this.trace.record('lookup past bans', () => lookup(this.user.id));
    }
}
```

## Log lines

Add `OtelLogSink` to your logger config and each log line becomes a log record carrying the trace and span ids of the dispatch that wrote it. The levels and channels you configure decide what reaches the backend, and your console output keeps running:

```ts
export default {
    logger: { sinks: [new OtelLogSink()] }
};
```

## Starting before the bot loads

Libraries that patch their modules only produce spans when their instrumentation registers before the bot imports them. List the plugin's preload entry, and the plugin's providers start from otel's env vars before any of your code runs:

```ts
export default {
    preload: ['./sentry.ts', '@seedcord/plugin-otel/preload']
};
```

The plugin finds the preloaded providers through otel's globals and reuses them. A Sentry file has to come first, so the plugin reuses Sentry's tracer provider.

## Gateway metrics

On a gateway bot, import `Otel` from `@seedcord/plugin-otel/gateway` instead. That entry fixes the transport, bridges the event keys, and reports the discord.js client's websocket ping and status as gauges, one point per shard. On an http bot, the base `Otel` attaches without them.

A negative queue time means your host clock runs behind Discord's. OpenTelemetry histograms reject negative measurements, so those dispatches never appear in the queue-time histogram, and the plugin logs each record that the SDK rejects.

---

<p align="center"><sub>Built by <a href="https://github.com/materwelonDhruv">@materwelonDhruv</a> & <a href="https://github.com/KTrain5169">@KTrain5369</a></sub></p>
