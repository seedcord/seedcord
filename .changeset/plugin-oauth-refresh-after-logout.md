---
'@seedcord/plugin-oauth': minor
---

Fixed a bug where one copy of your bot could refresh a user's tokens and save them again after `forget()` in another copy. The fix needs a `config.kv` driver that implements `KvVersionedDriver`, like `D1Driver`.
