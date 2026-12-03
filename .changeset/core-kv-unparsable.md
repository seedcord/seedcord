---
'@seedcord/core': patch
---

Fixed a kv collection throwing a raw `SyntaxError` when it read a record that another copy of your bot was still writing through unstorage's fs driver. It now throws a **SeedcordError** with `CoreKvUnparsable`, and passing `atomic: true` to unstorage 2's `fsDriver` stops the partial reads.
