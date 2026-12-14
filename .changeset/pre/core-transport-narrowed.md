---
'@seedcord/gateway': minor
'@seedcord/http': minor
---

Added `core.transport` and `core.runtime`, typed for your bot. On a gateway bot, `core.transport` is `'gateway'` and `core.runtime` is `'server'`. On an http bot, `core.transport` is `'http'` and `core.runtime` is `'server'` or `'edge'`, depending on where it runs.
