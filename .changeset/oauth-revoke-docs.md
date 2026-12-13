---
'@seedcord/plugin-oauth': patch
---

Fixed the `revoke()` docs to match Discord, which revokes every token of one authorization. They used to claim it ended all of a user's grants to your app.
