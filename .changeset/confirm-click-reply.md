---
'@seedcord/testing': patch
---

Fixed `click()` returning a confirm prompt that the bot already deleted. If you read that reply, you now get an error that tells you to use `followUps` on the command's reply.
