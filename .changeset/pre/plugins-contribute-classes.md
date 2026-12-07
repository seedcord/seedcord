---
'@seedcord/core': minor
'@seedcord/gateway': minor
'@seedcord/http': minor
---

Plugins now have a `contributes` field for the commands, handlers, and other classes that the plugin ships. When a bot attaches the plugin, it loads those classes, except any built for the other transport. Inside one of those classes, call `Plugin.of(this)` to get the plugin instance, whatever key the bot attached it under. `Subscriber` now has a public `core` so a subscriber can call `Plugin.of(this)` too.
