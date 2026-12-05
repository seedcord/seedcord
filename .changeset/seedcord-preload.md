---
'seedcord': minor
---

Added `preload` to `seedcord.config.ts` for code that has to start before your bot, like an OpenTelemetry instrumentation that patches `pg`. seedcord imports what you list there before your bot, in `seedcord dev` and in the built `index.mjs`.
