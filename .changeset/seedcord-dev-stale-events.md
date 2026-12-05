---
'seedcord': patch
---

Fixed the restart card that `seedcord dev` showed right after it started if you had edited a file just before running it. On macOS the file watcher reports that edit about 100ms late, and dev now skips an event for a file that hasn't changed since it started watching.
