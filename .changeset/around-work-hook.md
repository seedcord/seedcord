---
'@seedcord/core': minor
---

Added the `aroundWork` plugin hook and the protected `this.around()` method that runs it. Wrap work that your plugin starts itself, like a job on a timer, in `this.around()` to run every attached plugin's `aroundWork` hook around it.
