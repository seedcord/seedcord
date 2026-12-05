---
'seedcord': minor
---

Added `preload` to `seedcord.config.ts`. seedcord imports the listed files and packages before your bot, in `seedcord dev` and in the built `index.mjs`. Use it for code that has to start first, like an OpenTelemetry instrumentation for `pg`.
