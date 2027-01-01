---
'@seedcord/testing': patch
---

Fixed fake Discord crashing on or refusing a message or a modal with a `null` field, like `default_values: null` on a select menu or `custom_id: null` on two link buttons.
