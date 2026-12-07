---
'seedcord': patch
---

The CLI's prompts and terminal UI now treat more CI setups as non-interactive, like a Jenkins job, which doesn't set `CI`. They also turn off on a terminal that reports zero columns.
