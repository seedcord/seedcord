---
'create-seedcord': patch
---

Fixed the `/ping` command that a new project starts with. It reported a one-way time as its roundtrip, and now measures from the interaction to its reply.
