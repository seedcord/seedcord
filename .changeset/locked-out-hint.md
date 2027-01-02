---
'@seedcord/testing': patch
---

Improved the missing permission error for a bot that takes away its own permission in a channel. It now tells you to fix the bot before it suggests `channel.allow()`.
