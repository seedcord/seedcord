---
'@seedcord/types': minor
---

Added the `console` and `file` keys to `LoggerConfig` and to each channel's override, and `ILogSink` now takes the sink's `kind` as a type parameter, as in `ILogSink<'console'>`.
