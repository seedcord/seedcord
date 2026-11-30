---
'@seedcord/core': minor
---

**BREAKING:** `FolderExports` now needs `host: this.core`. It also loads the classes that other plugins list in their new `contributes` field, so your `is` check has to reject the ones meant for other registries.
