---
'@seedcord/testing': patch
---

Fixed every test failing with "Unknown Guild" when `@RegisterCommand('guild', [...])` has a server id that isn't in `commands.guilds`. Pass that id to `discord.guild()` to use the server in a test.
