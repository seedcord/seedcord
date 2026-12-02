---
'@seedcord/http': minor
---

An http bot can now set `bot.allowedMentions` in its config, and seedcord sends it with every reply, follow-up, edit, error card, and notice that doesn't set its own. If a reply sets its own `allowedMentions`, seedcord sends only that one, the same as `clientOptions.allowedMentions` on gateway.
