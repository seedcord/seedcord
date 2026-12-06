---
'@seedcord/errors': minor
---

Added the error codes that a kv collection throws when it can't read a stored record, gets a ttl that JSON can't store, or runs out of retries in `update()`. Also added the one that `D1Driver` throws for a table name it can't use.
