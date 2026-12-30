---
'@seedcord/plugin-otel': patch
---

Fixed a loop that filled the log when no logs endpoint was set. The plugin doesn't print log records to the console anymore.
