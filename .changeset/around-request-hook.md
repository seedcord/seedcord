---
'@seedcord/core': minor
---

Added the `aroundRequest` plugin hook, which wraps each request to a plugin's `fetch` or the interactions engine. A plugin can time a route with it or run the route inside a tracing context.
