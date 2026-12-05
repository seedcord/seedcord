---
'seedcord': patch
---

Fixed `seedcord dev` showing its restart card right after startup because macOS reports an edit about 100ms late, even one from just before you ran it. It now skips events for files that haven't changed since it started watching.
