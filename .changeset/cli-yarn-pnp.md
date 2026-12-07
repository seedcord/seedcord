---
'seedcord': patch
---

Fixed the wrong error in a Yarn Plug'n'Play project. The CLI asked you to add `seedcord` as a dev dependency even when the project had it, and now it tells you to set `nodeLinker: node-modules` in `.yarnrc.yml`.
