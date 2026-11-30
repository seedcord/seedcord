---
'@seedcord/core': minor
'@seedcord/gateway': minor
'@seedcord/http': minor
---

Plugins have a new `contributes` field for the commands, handlers, and other classes the plugin ships, and every bot that attaches the plugin loads the ones its transport supports. Inside one of those classes, call `Plugin.of(this)` to get the plugin instance, whatever key the bot attached it under. `Subscriber` now has a public `core` so a subscriber can call `Plugin.of(this)` too.
