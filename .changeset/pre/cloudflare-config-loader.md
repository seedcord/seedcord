---
'seedcord': minor
---

Fixed a bug where `seedcord` couldn't read `cloudflare.config.ts` on `@cloudflare/vite-plugin` 2.0, which changed what its config loader returns. The plugin's peer range now starts at 2.0.1, and `vite`'s starts at 8.4.2.
