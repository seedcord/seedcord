---
'@seedcord/core': minor
'@seedcord/gateway': minor
'@seedcord/http': minor
---

**BREAKING:** Renamed `'button'` to `'actions'` in `RowComponent`, its `super(...)` calls, and its `type` property. Its `component` is now `ActionRowBuilder<ButtonBuilder | OverflowMenuBuilder>`.
