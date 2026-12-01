---
'@seedcord/http': minor
---

An http bot can now set `bot.allowedMentions` once in its config, and every reply, follow-up, edit, and error card that doesn't pass its own `allowedMentions` sends it. A reply's own value replaces the default whole, the way `clientOptions.allowedMentions` works on gateway.
