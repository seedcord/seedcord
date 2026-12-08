---
'@seedcord/core': minor
---

Added the `rateLimited` bus key, which seedcord publishes each time the REST client holds a request until a Discord rate limit resets. seedcord also logs the wait at debug level on the `bot` channel.
