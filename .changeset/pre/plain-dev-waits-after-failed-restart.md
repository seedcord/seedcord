---
'seedcord': patch
---

Without a terminal, `seedcord dev` now keeps running when a restart fails, and logs the error and waits for `{"do":"restart"}` (better for agents). It'll still stop `seedcord dev` if the bot fails its first start.
