---
'@seedcord/core': minor
---

Added the `aroundKv` plugin hook. It wraps each call that `core.kv`, a plugin's `this.kv`, and seedcord's rate limits make to the kv driver. A plugin can time a slow driver with it or run the call inside a tracing context.
