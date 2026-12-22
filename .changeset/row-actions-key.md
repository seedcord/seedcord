---
'@seedcord/core': minor
'@seedcord/gateway': minor
'@seedcord/http': minor
---

**BREAKING:** Renamed `'button'` to `'actions'` in `RowComponent` and its `super(...)` calls. Its `component` is now `ActionRowBuilder<ButtonBuilder | OverflowMenuBuilder>`.
