---
'@seedcord/logger': patch
---

Fixed an edge bot that formatted log messages differently from a node bot, like `%d` cutting `3.7` down to `3` or `%o` printing an object as JSON. An edge bot now formats every message through node's `util.format`, the same as a node bot.
