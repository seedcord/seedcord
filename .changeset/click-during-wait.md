---
'@seedcord/testing': minor
---

**BREAKING:** Fixed `slash()` and other actions so a test can click an Undo button while the command waits on a timer. These actions now return at the start of a wait of a second or longer if the command has shown a button or a menu. The test will fail if you don't skip that wait with `discord.advance()` before it ends.
