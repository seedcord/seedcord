---
'@seedcord/core': patch
---

Fixed a kv collection's `get()` and `entries()`, which deleted a value that another program stored under the same key. They now throw a **SeedcordError** with `CoreKvNotARecord`.
