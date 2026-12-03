---
'@seedcord/core': minor
'@seedcord/gateway': minor
'@seedcord/http': minor
---

Added `waitUntil()`, which keeps the request open until a promise settles and publishes a rejection as `unknownException`. seedcord now also keeps the request open for a Discord call you don't await, so it finishes on Cloudflare Workers and before a node bot shuts down.
