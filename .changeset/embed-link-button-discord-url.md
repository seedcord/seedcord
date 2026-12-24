---
'discord-component-embed': patch
---

Fixed `<LinkButton>` accepting a `discord://` url. Discord shows the Open Graph card for an embed with one, so `toComponentEmbed` now throws on it, the same as for any url that isn't `http` or `https`.
