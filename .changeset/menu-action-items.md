---
'@seedcord/core': minor
'@seedcord/gateway': minor
'@seedcord/http': minor
---

Added overflow menus. Put `@MenuActionItemRoute` on a `MenuActionItemHandler` to run it when someone clicks a menu item with that custom ID. seedcord reports a fault in that handler with `interactionKind: 'menu-action-item'`.
