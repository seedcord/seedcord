---
'@seedcord/plugin-linked-roles': minor
---

`nameLocalizations` and `descriptionLocalizations` now accept functions that return translations after all plugins initialize. When a translation changes, the bot sends the updated records to Discord on its next start.
