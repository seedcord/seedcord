---
'discord-component-embed': patch
---

Fixed `<LinkButton>` accepting a `discord://` url. Discord shows the Open Graph card for one, so `toComponentEmbed` now throws on it like on any other url that isn't `http` or `https`.
