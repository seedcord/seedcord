---
'@seedcord/testing': patch
---

Fixed a crash when an embed's picture doesn't have a `url`, its author doesn't have a `name`, or its footer doesn't have `text`. Like Discord, the fake now removes that part of the embed.
