---
'@seedcord/plugin-tasks': minor
---

Added `reset()` to the tasks plugin, which clears a cron job's run count and your last `pause()` or `resume()`. Call it to run a task again after it used up its `maxRuns`.
