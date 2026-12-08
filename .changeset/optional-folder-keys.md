---
'@seedcord/types': minor
'@seedcord/gateway': minor
'@seedcord/http': minor
---

**BREAKING:** `subscribers` and a gateway bot's `bot.events` are now optional, and neither one takes `path: null` anymore. Delete `path: null`, and delete the whole key when nothing else is left in it.
