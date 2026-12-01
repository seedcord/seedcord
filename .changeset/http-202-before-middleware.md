---
'@seedcord/http': patch
---

An http bot now answers Discord's request with the 202 before it runs middleware and gates. Discord used to wait on that request until the middleware and gates finished.
