---
'@seedcord/core': patch
---

Fixed `core.url` under `seedcord dev` on a gateway bot with `dev.tunnel` set to a URL. It now returns that URL from the start, so a plugin like OAuth builds its links from your tunnel address on both transports.
