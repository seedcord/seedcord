---
'@seedcord/plugin-mongoose': minor
---

Fixed `_id` typed as a string on service documents. Mongoose stores a `Types.ObjectId` there, so call `toHexString()` where you need a string. A document interface doesn't need to extend `MongooseDocument` anymore, and a schema with string ids declares `_id: string` in its interface.
