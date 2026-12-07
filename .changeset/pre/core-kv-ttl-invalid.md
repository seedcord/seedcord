---
'@seedcord/core': patch
---

Fixed `set()` and `update()` on a kv collection, which accepted a ttl of `Infinity` or `NaN` and stored a record that every later read treated as expired. They now throw a **SeedcordRangeError** with `CoreKvTtlInvalid`.
