---
'@seedcord/core': minor
---

Added `aroundDispatch()` to `Plugin`. It runs around each interaction and gateway event, then again around each step inside, like the gates or the handler. A plugin can start an OpenTelemetry span there, and the REST calls in the handler nest under it.
