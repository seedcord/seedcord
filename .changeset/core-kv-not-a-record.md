---
'@seedcord/core': patch
---

Fixed `get()` on a kv collection deleting a stored value that isn't a kv record, like one that another program wrote under the same key. It now throws a **SeedcordError** with `CoreKvNotARecord`.
