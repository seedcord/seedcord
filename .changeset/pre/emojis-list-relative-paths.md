---
'seedcord': minor
---

**BREAKING:** `seedcord emojis list --json` now writes `folder` relative to the folder that holds `seedcord.config.ts`, the same as `emojis.dir`, and each `file` relative to `folder`, where it used to write absolute paths.
