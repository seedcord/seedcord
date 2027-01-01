---
'@seedcord/testing': patch
---

Fixed fake Discord's permissions for emojis. A bot needs `CreateGuildExpressions` to add one, and it can also edit and delete its own emojis with that.
