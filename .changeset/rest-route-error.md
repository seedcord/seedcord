---
'@seedcord/errors': minor
---

Added `CoreRestRouteUnavailable`, which a REST call rejects with when a plugin has `aroundRest` and the installed `@discordjs/rest` no longer has the route template that seedcord reads.
