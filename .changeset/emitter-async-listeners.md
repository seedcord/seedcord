---
'@seedcord/event-emitter': minor
---

`on()`, `once()`, and `off()` now take a listener that returns any value, so an async listener no longer needs an `eslint-disable` for `no-misused-promises`.
