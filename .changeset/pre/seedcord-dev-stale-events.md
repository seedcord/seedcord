---
'seedcord': patch
---

Fixed `seedcord dev` showing its restart card right after startup if you saved a file just before you ran it. macOS sends the file event roughly 100ms late, so `seedcord dev` now skips events for files that haven't changed since it started watching.
