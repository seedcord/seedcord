---
'@seedcord/testing': patch
---

Fixed two `discord.advance()` calls at the same time. The second call now throws right away with an error that tells you to `await` the first one.
