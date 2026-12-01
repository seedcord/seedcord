---
'@seedcord/http': minor
---

An http bot can now set `bot.allowedMentions` in its config, and seedcord sends it with every reply, follow-up, edit, error card, and notice that doesn't set its own. A reply's own `allowedMentions` replaces it instead of merging, the same as `clientOptions.allowedMentions` on gateway.
