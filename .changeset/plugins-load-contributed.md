---
'@seedcord/plugin-tasks': minor
'@seedcord/plugin-kysely': minor
'@seedcord/plugin-mongoose': minor
---

Other plugins can now add tasks or services for this plugin to load by listing them in their new `contributes` field. `Task`, `KyselyService`, and `MongooseService` now have a public `core` so those classes can call `Plugin.of(this)`.
