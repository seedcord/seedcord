---
'@seedcord/errors': minor
---

Added `CorePluginOfNotContributed`, which `Plugin.of()` throws if the class isn't in the `contributes` field of any plugin on that bot. Removed `CoreControllerPathMissing` since seedcord no longer throws it.
