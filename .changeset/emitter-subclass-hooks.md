---
'@seedcord/event-emitter': minor
---

Added `onListenerAdded`, which runs each time `on()` or `once()` adds a listener. `emitSafe()`, `onListenerRun`, and `onListenerError` now have docs, and the README shows how a subclass uses them with async listeners.
