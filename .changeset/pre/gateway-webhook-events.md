---
'@seedcord/gateway': minor
---

A gateway bot's event handlers now also take `applicationAuthorized` and `applicationDeauthorized`, which Discord posts to your bot's web server when someone installs or removes your app. One handler can take them alongside discord.js events.
