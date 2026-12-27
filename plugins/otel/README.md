<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://cdn.seedcord.org/assets/wordmark-dark.webp" />
    <img src="https://cdn.seedcord.org/assets/wordmark-light.webp" alt="seedcord" width="440" />
  </picture>
</div>

<div align="center">
  <h3>The whole Discord bot, typed end to end</h3>
  <a href="https://seedcord.org">Website</a> ·
  <a href="https://seedcord.org/guide/">Guide</a> ·
  <a href="https://seedcord.org/docs">Reference</a> ·
  <a href="https://seedcord.org/chat/">Discord</a>
</div>

<br />

<div align="center">

[![npm](https://img.shields.io/npm/v/@seedcord/plugin-otel?style=flat-square&logo=npm&logoColor=c8341f&label=&labelColor=1f1f1f&color=c8341f)](https://www.npmjs.com/package/@seedcord/plugin-otel) [![node](https://img.shields.io/node/v/@seedcord/plugin-otel?style=flat-square&label=node&labelColor=1f1f1f&color=4d7d33)](https://nodejs.org) [![license](https://img.shields.io/npm/l/@seedcord/plugin-otel?style=flat-square&label=license&labelColor=1f1f1f&color=f8f6e8)](LICENSE)

</div>

## About

`@seedcord/plugin-otel` sends your bot's traces, metrics, and logs to an OpenTelemetry collector or backend over OTLP/HTTP.

Install it when you want to see how long your commands, REST calls, and kv calls take, and which ones fail. It works with a gateway bot, with an http bot on your own server, and with an http bot on Cloudflare Workers.

seedcord finally has a release candidate! The framework is very stable now, though you may need to change your bot if we find things that need small breaking fixes. The changelog will have everything you need to safely update your bot.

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

Check out the [OpenTelemetry guide](https://seedcord.org/guide/plugins/otel/) to learn about the options, the env variables, and the preload entry. The [signals page](https://seedcord.org/guide/plugins/otel-signals/) lists the spans, metrics, and log records that the plugin sends, and shows how to add your own.

---

<p align="center"><sub>Built by <a href="https://github.com/materwelonDhruv">@materwelonDhruv</a> & <a href="https://github.com/KTrain5169">@KTrain5169</a></sub></p>
