---
'@seedcord/errors': minor
---

**BREAKING:** Renamed `CorePluginKvOutsideAttach` to `CorePluginOutsideAttach` because a plugin that `attach()` didn't build now gets it from `this.around()` as well as from `this.kv`.
