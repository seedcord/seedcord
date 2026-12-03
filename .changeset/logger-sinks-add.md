---
'@seedcord/logger': minor
---

**BREAKING:** The logger now writes to the sinks in `sinks`, top-level and per channel, on top of the default console and the development log file, where it used to write only to them. The logger now throws if `sinks` holds a console sink, so move it to the new `console` key and move a file sink to `file`. Pass `false` to either key to turn that default off.
