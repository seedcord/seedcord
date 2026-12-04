---
'@seedcord/core': patch
---

Fixed `set()` and `update()` on a kv collection storing a record with a ttl of `Infinity` or `NaN` that every later read treated as expired. They now throw a **SeedcordRangeError** with `CoreKvTtlInvalid`.
