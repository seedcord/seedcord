---
'@seedcord/types': minor
---

Added `KvVersionedDriver`, a `KvDriver` whose `setIf()` and `deleteIf()` change a key only while it still has the version that `getVersioned()` read.
