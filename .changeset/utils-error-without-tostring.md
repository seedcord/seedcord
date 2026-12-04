---
'@seedcord/utils': patch
---

Fixed a crash in seedcord's error reporting when your code throws a value without `toString`, like `Object.create(null)`.
