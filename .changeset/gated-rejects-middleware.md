---
'@seedcord/http': patch
---

Fixed `@Gated` on interaction middleware. It compiled, but dispatch never ran those gates, so the middleware ran for every caller. It's a compile error now, the same as on gateway.
