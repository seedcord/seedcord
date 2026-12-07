---
'seedcord': patch
---

Fixed the two-copies warning for `@seedcord/core` on every CLI command under Yarn's pnpm linker. `seedcord` now peers on `@discordjs/builders`, so Yarn installs one copy of core.
