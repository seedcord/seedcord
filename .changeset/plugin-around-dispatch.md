---
'@seedcord/core': minor
---

Added `aroundDispatch()` to `Plugin`, which runs around each interaction dispatch on both transports. A plugin can start an OpenTelemetry span there, and the REST calls in the handler nest under it.
