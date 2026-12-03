---
'@seedcord/core': patch
---

Fixed a kv collection throwing a raw `SyntaxError` when it read a record that another process hadn't finished writing, like a file from unstorage's fs driver. `get()`, `update()`, `entries()`, and a `Cooldown` charge now throw a **SeedcordError** with `CoreKvUnparsable` and the key in its message.
