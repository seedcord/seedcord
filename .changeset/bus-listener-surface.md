---
'@seedcord/core': minor
---

**BREAKING:** `core.bus` now has only `publish`, `on`, `once`, `off`, and `waitFor`, and `publish` no longer returns a boolean. Call `off` where you called `removeListener`.
