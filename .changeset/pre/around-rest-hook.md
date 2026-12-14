---
'@seedcord/core': minor
---

Added the `aroundRest` plugin hook. It wraps each Discord REST call that the bot makes, discord.js's own calls included, so a plugin can time the call or run it inside a tracing context.
