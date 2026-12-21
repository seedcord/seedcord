---
'@seedcord/http': minor
---

An http bot now runs event handlers for the webhook events that Discord posts to it, like an app install or a purchase. Set `bot.events` and register a handler with `@RegisterEvent([WebhookEvents.ApplicationAuthorized])`.
