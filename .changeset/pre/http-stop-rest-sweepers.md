---
'@seedcord/http': patch
---

Fixed `seedcord dev` keeping every stopped http bot in memory on a server. The REST client's sweep intervals kept running after shutdown, and they held the old bot until the process exited.
