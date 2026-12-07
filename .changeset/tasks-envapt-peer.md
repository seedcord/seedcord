---
'@seedcord/plugin-tasks': patch
---

Fixed the bot's logger setup not applying to task log lines under Yarn's pnpm linker. The plugin now peers on `envapt`, so Yarn gives it the bot's copy of `@seedcord/logger`.
