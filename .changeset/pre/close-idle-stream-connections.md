---
'@seedcord/core': patch
'@seedcord/gateway': patch
'@seedcord/http': patch
---

Fixed a node bot that waited 5 extra seconds to shut down when a plugin's `fetch()` had returned a server-sent events stream.
