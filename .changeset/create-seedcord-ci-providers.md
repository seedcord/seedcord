---
'create-seedcord': patch
---

The interview now skips its prompts in more CI setups, like a Jenkins job, which doesn't set `CI`. It also skips them on a terminal that reports zero columns.
