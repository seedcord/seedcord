---
'@seedcord/core': minor
'@seedcord/gateway': minor
'@seedcord/http': minor
---

Added `D1Driver`, which stores `config.kv` in a Cloudflare D1 database. A collection's `update()` now keeps both changes when two copies of your bot update one record at once through `D1Driver` or another driver that implements `KvVersionedDriver`. It runs your function again on the newer record, so keep that function free of side effects.
