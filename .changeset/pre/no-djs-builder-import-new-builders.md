---
'@seedcord/eslint-plugin': patch
---

Fixed `no-djs-builder-import` so it flags every builder that `discord.js` re-exports, like the overflow menu, collapsible, color picker, and `SelectMenuBuilder`.
