---
'@seedcord/core': minor
'@seedcord/gateway': minor
'@seedcord/http': minor
---

Added `waitUntil()`, which keeps the request open until a promise settles. If the promise rejects while the bot runs, seedcord publishes the error as `unknownException`. seedcord now also keeps the request open for a Discord call that you don't await.
