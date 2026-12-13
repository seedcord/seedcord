---
'@seedcord/types': minor
'@seedcord/gateway': minor
'@seedcord/http': minor
---

**BREAKING:** `subscribers`, `bot.interactions`, `bot.commands`, and a gateway bot's `bot.events` are now optional, and none of them takes `path: null` anymore. Delete `path: null`, and delete the whole key when nothing else is left in it.
