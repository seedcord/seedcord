---
'@seedcord/plugin-i18n': minor
---

**BREAKING:** The i18n plugin now stops your bot at startup when `path` doesn't have the `.ftl` file for `base`. If you only translate commands, add that file and leave it empty.
