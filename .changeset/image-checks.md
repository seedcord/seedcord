---
'@seedcord/testing': patch
---

Fixed the fake Discord accepting any file as an emoji or a webhook avatar. It now refuses a bad emoji image, and an animated image makes an animated emoji in discord.js bots as well.
