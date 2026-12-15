---
'@seedcord/plugin-mongoose': minor
---

**BREAKING:** Fixed `MongooseDocument` to type `_id` as `Types.ObjectId` by default. Use `doc._id.toHexString()` where your bot expects a string. If your schema declares `_id: String`, extend `MongooseDocument<string>`.
