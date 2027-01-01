---
'@seedcord/testing': patch
---

Fixed the tests of a Workers bot not loading when the bot imports from `discord-api-types/payloads` or any other entry besides `v10`.
