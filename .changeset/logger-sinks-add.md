---
'@seedcord/logger': minor
---

**BREAKING:** The logger now keeps the default console and log file when you set `sinks`, and it keeps the top-level `sinks` when a channel sets its own. Move a console sink from `sinks` to the new `console` key because the type of `sinks` no longer allows one. Move a file sink to `file` to replace the development log file, or pass `false` to either key to turn that default off.
