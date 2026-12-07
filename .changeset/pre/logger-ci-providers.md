---
'@seedcord/logger': patch
---

In development, the console now prints JSON lines in more CI setups, like a Jenkins job, which doesn't set `CI`. It also prints them on a terminal that reports zero columns.
