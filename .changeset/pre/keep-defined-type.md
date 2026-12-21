---
'@seedcord/utils': patch
---

Fixed the return type of `keepDefined()`, which still allowed `null` and `undefined` in each value it returns.
