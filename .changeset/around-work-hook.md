---
'@seedcord/core': minor
---

Added the `aroundWork` plugin hook and the protected `this.around()` method that runs it. A plugin wraps its own work in `this.around()`, like a job it starts on a timer, and every attached plugin's `aroundWork` hook wraps that work.
