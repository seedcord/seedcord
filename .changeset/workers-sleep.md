---
'@seedcord/testing': patch
---

Fixed `discord.advance()` for a bot on Cloudflare Workers that imports its timers from `node:timers` or `node:timers/promises`. It now skips those waits.
