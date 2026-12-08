---
'@seedcord/types': minor
'@seedcord/gateway': minor
'@seedcord/http': minor
---

`subscribers` is now optional on both transports, and so is `bot.events` on a gateway bot. A config without them works the same as `{ path: null }`.
