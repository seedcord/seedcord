---
'create-seedcord': minor
---

`create-seedcord` now asks whether the seedcord CLI can send anonymous usage data, shows the event it would send, and sends its own `create` event after a yes. It doesn't ask in CI or under a coding agent. Its interview also skips the prompts in more CI setups than before, like a Jenkins job.
