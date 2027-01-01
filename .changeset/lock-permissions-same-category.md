---
'@seedcord/testing': patch
---

Fixed `lock_permissions` on fake Discord for a channel that's already in the category. Like Discord, it no longer copies the category's permissions then.
