---
'@seedcord/http': patch
---

An http bot now sends its 202 to Discord before it runs plugin members, middleware, and gates, so Discord doesn't have to wait extra on them.
