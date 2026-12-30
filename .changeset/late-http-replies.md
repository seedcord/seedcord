---
'@seedcord/http': patch
---

Fixed a bug where a follow-up, edit, or delete more than 15 minutes after the interaction made all of the bot's later requests to Discord fail until it restarted.
