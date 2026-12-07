---
'seedcord': patch
---

Without a terminal, `seedcord dev` now keeps running when a restart fails, so an agent can fix the code and send `{"do":"restart"}`. It still exits if the bot fails its first start.
