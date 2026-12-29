---
'@seedcord/plugin-linked-roles': minor
---

`nameLocalizations` and `descriptionLocalizations` on a Linked Roles record can now be functions, so you can read the translations from your Fluent files with `i18n.localizations()`. The plugin calls them once while the bot starts.
