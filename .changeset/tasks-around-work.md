---
'@seedcord/plugin-tasks': minor
---

Each task's `execute()` now runs inside every attached plugin's `aroundWork` hook, so a tracing plugin can wrap a task run.
