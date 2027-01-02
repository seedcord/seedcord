---
'@seedcord/testing': patch
---

Fixed a timeout in tests where an Undo button cancels a handler's wait with `clearTimeout()`.
