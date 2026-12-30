---
'seedcord': patch
---

Fixed third-party plugins loading a second copy of `@seedcord/core` when your bot's folder doesn't have its own `package.json`. The CLI now finds those plugins by reading the `package.json` in the closest parent folder.
