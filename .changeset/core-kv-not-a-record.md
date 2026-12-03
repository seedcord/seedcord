---
'@seedcord/core': patch
---

Fixed a kv collection's `get()` and `entries()`, which deleted a stored value that isn't a kv record. They now throw a **SeedcordError** with `CoreKvNotARecord`.
