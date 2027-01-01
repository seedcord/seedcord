---
'@seedcord/testing': patch
---

Fixed the permissions for a bot that fetches its own webhook. It doesn't need `ManageWebhooks` for that anymore.
