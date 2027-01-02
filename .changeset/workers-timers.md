---
'@seedcord/testing': patch
---

Fixed `setTimeout().unref()` and `promisify(setTimeout)` throwing an error in the tests of a Cloudflare Workers bot.
