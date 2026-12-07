---
'@seedcord/core': patch
---

Fixed a kv collection's `get()` deleting a record that you stored as `undefined`. `entries()` now yields that record too.
