---
'@seedcord/plugin-tasks': minor
---

**BREAKING:** Fixed a bug where cron jobs lost their state when a bot with a `kv` driver restarted. A task you paused is now still paused after a restart, and a task with `maxRuns: 1` no longer runs again each time the bot starts. Call the new `reset()` if you want that task to run again.
