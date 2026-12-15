---
'@seedcord/http': minor
---

Added `this.fields.getPickedColor()` to read the color picker from a modal submit. It returns the color as an RGB integer, or `null` when someone submits the modal without picking a color in an optional picker.
