---
'@seedcord/core': patch
---

Fixed a bug where a kv collection's `get()` deleted a record that you stored as `undefined`. `entries()` now yields that record too.
