---
'@seedcord/testing': patch
---

Fixed `bun --bun vitest` giving your tests the values from your bot's real `.env`. Tests now get them from `.env.test` and your shell, like on Node.
