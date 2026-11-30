---
'@seedcord/core': patch
---

`seedcord dev` now refuses to reload a file you save if it reads `Emojis`, `Commands`, or `ContextMenus` at its top level, the same as when the bot starts. That line used to load fine in dev and only throw the next time the bot started or you deployed.
