---
'@seedcord/gateway': patch
'@seedcord/http': patch
---

Fixed `update()` and `edit()` failing on a message that has plain text or embeds. Both now replace the old text and embeds with your components.
