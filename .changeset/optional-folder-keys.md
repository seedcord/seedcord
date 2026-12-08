---
'@seedcord/types': minor
'@seedcord/gateway': minor
'@seedcord/http': minor
---

**BREAKING:** `subscribers` and a gateway bot's `bot.events` are now optional, and neither one takes `path: null` anymore. Delete the key from a config that sets `path: null`.
