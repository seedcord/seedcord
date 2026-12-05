---
'seedcord': minor
---

Added `preload` to `seedcord.config.ts`, which is a list of files and packages that seedcord imports before your bot in `seedcord dev` and in the built `index.mjs`. Use it for code that has to start first, like an OpenTelemetry instrumentation that patches `pg`.
