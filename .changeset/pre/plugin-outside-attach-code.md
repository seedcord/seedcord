---
'@seedcord/errors': minor
---

**BREAKING:** Renamed `CorePluginKvOutsideAttach` to `CorePluginOutsideAttach` because `this.around()` now throws it too, like `this.kv`, on a plugin that `attach()` didn't build.
