---
'@seedcord/logger': patch
---

Fixed a sink added with `installSink` never getting its `dispose()` called. seedcord now calls it when you dispose the handle and when a node bot shuts down.
