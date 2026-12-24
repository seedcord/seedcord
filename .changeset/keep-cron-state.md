---
'@seedcord/plugin-tasks': patch
---

Fixed cron jobs losing the last call to `pause()` or `resume()`, the `maxRuns` count and last run time after a restart with a `kv` driver that keeps data.
