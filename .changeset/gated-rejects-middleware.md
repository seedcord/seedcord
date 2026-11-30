---
'@seedcord/http': patch
---

Fixed `@Gated` on interaction middleware, which compiled even though dispatch never ran those gates. It's a compile error now, the same as on gateway.
