---
'@seedcord/testing': patch
---

Fixed the permission for typing in a thread. A bot now needs `SendMessagesInThreads` instead of `SendMessages`, and typing without the permission fails with error 50001, like on Discord.
