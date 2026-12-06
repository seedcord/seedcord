---
'@seedcord/types': minor
---

Added the `console` and `file` keys to `LoggerConfig` and to each channel's override. `ILogSink` now takes its `kind` as a type parameter, like `ILogSink<'console'>`, and `sinks` only takes sinks whose `kind` isn't `'console'`.
