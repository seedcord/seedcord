---
'@seedcord/testing': patch
---

Fixed `discord.dispatch()` doing nothing for some events from a server's channel without a `guild_id`. It now throws an error that shows what to add.
