---
'@seedcord/testing': patch
---

Fixed the error for an aborted `setTimeout()` from `node:timers/promises` and for an aborted `scheduler.wait()` on Workers. Your bot now gets the same error in a test as in production.
