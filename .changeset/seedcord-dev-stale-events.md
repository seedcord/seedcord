---
'seedcord': patch
---

Fixed `seedcord dev` showing its restart card right after startup when you saved a file just before running it because macOS reports that change about 100ms late. It now skips events for files that haven't changed since it started watching.
