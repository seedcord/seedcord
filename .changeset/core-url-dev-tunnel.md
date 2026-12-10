---
'@seedcord/core': patch
---

Fixed `core.url` under `seedcord dev` on a gateway bot with `dev.tunnel` set to a URL. It returned your localhost address, so a plugin like OAuth built its links from localhost.
