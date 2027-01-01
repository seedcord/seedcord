---
'@seedcord/testing': patch
---

Fixed `discord.expectError('')` accepting any error. It now throws an error because an empty string matches every message.
