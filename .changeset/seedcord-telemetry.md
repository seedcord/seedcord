---
'seedcord': minor
---

Added anonymous usage data to the CLI, which it sends only after you opt in with `seedcord telemetry enable`, the `create-seedcord` prompt, or `SEEDCORD_TELEMETRY=1`. Set `DO_NOT_TRACK=1` to turn it off in a shell. Set `telemetry: false` in `seedcord.config.ts` to turn it off for that one project, unless someone sets `SEEDCORD_TELEMETRY=1`.
