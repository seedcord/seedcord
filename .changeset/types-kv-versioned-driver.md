---
'@seedcord/types': minor
---

Added `KvVersionedDriver`, a `KvDriver` whose `setIf()` and `deleteIf()` change a key only if nothing wrote it since `getVersioned()` read it.
