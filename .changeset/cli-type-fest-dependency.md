---
'seedcord': patch
---

Fixed `dev` in `seedcord.config.ts` accepting any key under a strict install like Yarn's pnpm linker. seedcord's types import `type-fest`, which seedcord didn't install, so TypeScript read the `dev` type as `any`.
