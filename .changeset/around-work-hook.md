---
'@seedcord/core': minor
---

Added the `aroundWork` plugin hook and the protected `this.around()` method that runs it. Wrap work that your plugin starts itself, like a job on a timer, in `this.around()`, and every attached plugin's `aroundWork` hook runs around it.
