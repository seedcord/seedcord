---
'@seedcord/core': minor
'@seedcord/gateway': minor
'@seedcord/http': minor
---

**BREAKING:** Renamed `'button'` to `'actions'` in `RowComponent` and `super(...)` calls because that row also holds overflow menus now. Its `component` is now `ActionRowBuilder<ButtonBuilder | OverflowMenuBuilder>`. Replace `'button'` with `'actions'` in your code.
