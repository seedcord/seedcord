---
'@seedcord/core': minor
---

Added the `aroundKv` plugin hook. It wraps kv reads, writes, and deletes, so a plugin can time a slow driver or run the call inside a tracing context.
