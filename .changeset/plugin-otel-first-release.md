---
'@seedcord/plugin-otel': minor
---

Added `@seedcord/plugin-otel`, which sends a bot's traces, metrics, and logs to an OpenTelemetry backend over OTLP. Each dispatch becomes a span with a child for each step. It works with gateway bots and with http bots on a server or on Workers.
