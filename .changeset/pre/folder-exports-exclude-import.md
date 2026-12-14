---
'@seedcord/core': patch
---

Fixed `FolderExports` importing the files under its `exclude` folders when it loads. If a file there threw on import, `load()` and `scan()` threw too, and the error showed up twice in your logs.
