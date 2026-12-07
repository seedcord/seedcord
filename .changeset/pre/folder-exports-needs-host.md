---
'@seedcord/core': minor
---

**BREAKING:** `FolderExports` now needs `host: this.core`. It also loads the classes that other plugins list in their new `contributes` field, so any plugin can define a kind of class for other plugins to contribute. Your `is` check has to reject the classes meant for other registries.
