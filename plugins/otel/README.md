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

`@seedcord/plugin-otel` sends your bot's traces, metrics, and logs over OTLP, the OpenTelemetry protocol, to any backend or collector that accepts it. Each dispatch becomes a span with a child for each step, and the plugin counts dispatches, replies, REST calls, and faults.

It works with a gateway bot, with an http bot on your own server, and with an http bot on Cloudflare Workers. On every runtime, it traces Discord REST calls, kv calls, requests to plugin routes, and plugin work. On Workers it exports each time a traced call ends, like a dispatch or a request to a plugin's route.

seedcord is in beta, so a minor version can break your bot. Each release's changelog says what changed and how to update.

## Installation

```sh
pnpm add @seedcord/plugin-otel @opentelemetry/api
```

## Usage

Attach the plugin in `bot.ts` and pass your collector's address:

```ts
// src/bot.ts
import { Seedcord } from '@seedcord/http';
import { Otel } from '@seedcord/plugin-otel';

export default new Seedcord({
    bot: {
        interactions: { path: './handlers' },
        commands: { path: './commands' }
    }
}).attach('otel', Otel, { endpoint: 'http://localhost:4318' });
```

The plugin adds `v1/traces`, `v1/metrics`, and `v1/logs` to the address. Without `endpoint`, it reads `OTEL_EXPORTER_OTLP_ENDPOINT`. With neither set, it writes each signal to the console.

Inside a handler, `this.trace.record()` runs your code in a child span of the handler's step:

```ts
// pastBans is your own function
const bans = await this.trace.record('load past bans', () => pastBans(this.user.id));
```

On a server bot, add `@seedcord/plugin-otel/preload` to `preload` in `seedcord.config.ts` to start the providers before your bot loads. An instrumentation for a library like `pg` needs them that early. With the preload, set the address in `OTEL_EXPORTER_OTLP_ENDPOINT` and attach the plugin without `endpoint` because `attach()` throws for options that change the providers.

Check out the [OpenTelemetry guide](https://seedcord.org/guide/plugins/otel) to learn about the options, the spans and metrics, and how to do your own spans.

---

<p align="center"><sub>Built by <a href="https://github.com/materwelonDhruv">@materwelonDhruv</a> & <a href="https://github.com/KTrain5169">@KTrain5169</a></sub></p>
