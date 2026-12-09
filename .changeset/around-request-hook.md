---
'@seedcord/core': minor
---

Added the `aroundRequest` plugin hook, which wraps each request to a plugin's `fetch` or the interactions engine. It also wraps the 404 that a gateway bot sends when a request misses every plugin route. A plugin can time a route with it or run the route inside a tracing context.
