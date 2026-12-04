---
'@seedcord/http': patch
---

Fixed an http bot answering clicks that `ignoreCustomIds` lists with the unhandled reply. The router now skips them after it publishes them to `anyInteraction`.
