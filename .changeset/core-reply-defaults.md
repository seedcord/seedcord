---
'@seedcord/core': minor
---

**BREAKING:** `BaseReplySender`'s constructor now takes `{ ephemeral, allowedMentions }` in place of the ephemeral boolean. An older `@seedcord/gateway` or `@seedcord/http` still passes the boolean, so its default replies go out public, and you have to upgrade them together with this release.
