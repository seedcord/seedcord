---
'@seedcord/core': minor
'@seedcord/gateway': minor
'@seedcord/http': minor
---

A plugin for both transports can now ship one `SlashHandler` for its command. Gateway and http bots both load a handler that extends a base from the new `@seedcord/core/handlers` entry. `@Gated` now comes from `@seedcord/core` and works on those handlers too.
