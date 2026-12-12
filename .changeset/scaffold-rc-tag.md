---
'create-seedcord': patch
---

Fixed a bug where a release candidate of `create-seedcord` installed the stable seedcord packages into a new project. It now installs from the `next` tag, the same as a `-next` prerelease.
