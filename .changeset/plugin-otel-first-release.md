---
'@seedcord/plugin-otel': minor
---

Added `@seedcord/plugin-otel`, which sends a bot's traces, metrics, and logs over OTLP. Every dispatch becomes a span with its REST calls nested inside and Discord's tokens kept out of every span, and one endpoint in the plugin options is the whole setup.
