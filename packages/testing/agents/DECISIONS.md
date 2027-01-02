# What we decided

You can question any decision in this file if you have proof, like a test that passes for a broken bot. Without proof, keep it.

Only add a decision that someone would otherwise undo or report as a bug. Write it in one line, and leave it out if the code, its TSDoc, or a test already shows it. Open work belongs in an issue. Delete a line once it stops being true.

## Keep these

- `mod.in(channel).send('hi')` reads like what a person does. Keep new methods on the person who does the thing.
- `click()` and `select()` accept the bot's own `CustomId`.
- `submit()` fills in every kind of modal input.
- `slash()` completes the bot's commands and options because `seedcord codegen` writes their types.
- People can do what the kit doesn't cover with `discord.route()`, `discord.dispatch()`, `discord.webhookEvent()`, `visit()`, `member.rest`, and `data`.
- A test fails when Discord refuses one of the bot's requests, even if the bot caught the error. The message for a missing permission shows how to grant it.
- Setup takes one line in `vitest.config.ts`.
- The same test file works on Node and on Cloudflare Workers.
- `test.extend`, `vi.stubGlobal('fetch')`, and MSW work with the kit. `test.concurrent` and `vi.useFakeTimers()` give a clear error because the kit has its own clock.

## Ideas we turned down

People can already do each of these with `discord.route()`, with Vitest, or with a few lines in their test:

- a list of all requests that the bot sent
- audit log entries for what people do
- finding a channel by its name
- a `core` that switches to the new bot after a restart. `discord.restart()` returns the new one
- `discord.fetch()`. Use `visit()`
- one method that replaces both `dispatch()` and `webhookEvent()`
- small helpers for one situation, like `alice.denyLogins()`, `alice.entitle()`, or `guild.ban(person)`
- `role.can()`. Use `member.can()` because a role can have other permissions in each channel
- running `seedcord dev` on the fake Discord

We also don't check every wrong argument because TypeScript already rejects most of them.

## How the kit behaves on purpose

### People and servers

- `guild.member('bob')` adds Bob as an old member. With `guild.join('bob')` he joins during the test, and the bot gets the event. `discord.guild()` and `discord.join()` do the same for servers.
- `discord.user('alice')` creates someone who installed the bot on their own account.
- To test a server without the bot, create it and call `guild.bot.leave()`.
- `alice.in(channel)` returns a new object each time, so compare people by `id`.
- `alice.can('SendMessages')` checks the server. `alice.in(channel).can('SendMessages')` checks that channel.
- `grant()` and the `permissions` option create a real role for that person, and it shows up in `roles`. For a test about the order of roles, create them with `guild.role()`.
- `guild.bans` lists people, so `expect(guild.bans).not.toContain(bob)` checks that Bob isn't banned. `guild.banReason(bob)` returns the reason.
- A second channel, role, or emoji with the same name needs its own `id`. It's an error without one because it's usually a mistake.
- If a test adds something after the bot started, the bot gets an event for it. Calls like `guild.channel()` don't wait for the bot, so `messages` and `threads` give an error until the test has waited for a handler that's still running. The kit doesn't notice a plain `client.on()` listener that's still running.
- If a gateway bot can't view a channel, it gets that channel with the name `___hidden___`, the same as on Discord. It gets the real one in a `channelUpdate` event once it can view it.

### Messages and components

- A reply and the same message in `channel.messages` are two objects, so compare them by `id`.
- `components` only lists what people can click or pick from. `data.components` has everything.
- `select(menu, 'text')` looks for an option with that value first, then for one with that label.
- `channel.message()` creates a message from before the test. It turns on the v2 flag when the components need it.
- A test gets an error if it reads the `messages` or `threads` of a deleted channel.

### Errors

- `discord.expectError()` needs the error that you expect as its argument. Without one, it would also accept a crash in the bot.
- Most mistakes in a test share one error code, `TestingSetupInvalid`. The message explains the mistake.
- A forgotten `await` fails the test at its end, even on a `Promise.all()` or in a `forEach()`. The kit doesn't detect it for calls through `rest`. It also misses a `Promise.all()` or a `forEach()` that finishes before the test does.
- A 404 on a GET request is fine because bots use that to check whether something exists.
- `logger.error()` only fails the test if the bot passes it an `Error`.
- An event is fine without a handler. A handler without the intent for its event is an error because it would never run.
- Some events come from servers and from DMs, and each has its own intent. One of the two is enough because most bots only want one.
- A missing discord.js partial isn't an error because a bot can skip old messages on purpose.
- A field that Discord doesn't have anywhere is an error because it's probably a typo. Discord ignores a real field in the wrong request, and so does the fake.

### `discord.route()`

- A route changes the answer that the bot gets. People still get the fake's own answer, except on Discord's login page.
- Write an id in the path as `:guild` or as a number. The test fails if the path doesn't exist in Discord and the bot never calls it because that's probably a typo.
- To send an error, return a `Response`. The kit refuses a plain number like `500` because the bot would get it as a successful answer.

### Time

- Slow code that blocks the bot counts toward Discord's 3 second limit, the same as in production.
- `slash()` returns when the bot waits for a click, even if the bot is also doing other slow work.
- It also returns when a handler shows a button and then sleeps for a second or longer. A test couldn't click Undo otherwise. The handler has to send that button itself, so a button from an older message doesn't count. The test fails if it ends before that timer runs because nothing has checked the code after the wait.
- That check only covers a handler's first wait because some handlers update a message for as long as the bot runs. It also misses a handler that opens a collector and is still busy with slow work when the test ends. A wait inside a timer's callback or a scheduled task isn't checked either.
- A test also fails if a handler waits for a click and has a separate timer open, like one that removes its buttons after an hour. The kit can't tell that timer from a sleep, and `discord.advance()` runs both.
- The kit can't tell sleep from slow work while a timer is open, like a query with a time limit. Once the handler has shown a button, an action waits 250 ms for that work. `discord.advance()` only waits 25 ms for it, and so does the kit when a test ends.
- `sleep()` from `node:timers/promises` also counts as a wait with `{ ref: false }`. If it didn't count, the test would fail with "still working" when a handler awaits it.
- `process.hrtime()` and `process.uptime()` keep the real time after `discord.advance()`.
- A cron job makes a long `discord.advance()` slow because the cron library checks the time every 30 seconds.
- Vitest's `vi.advanceTimersByTime()` can make the bot send a request twice because the request times out during the jump. `discord.advance()` doesn't have this problem.
- On Workers, background work can take 30 seconds after the response. Longer work is an error because Cloudflare would stop it. Work that takes almost exactly 30 seconds can pass or fail because the clock also runs in real time.

### Bun and Workers

- On Bun, the fake only answers `fetch()`. A bot gets an error if it calls Discord through `node:https`. The kit can't stop a bot that imports `undici` itself, so run that bot's tests on Node.
- On Workers, `discord.advance()` can't skip `timers.promises.setTimeout()` because that object is read-only there. It skips the same function when a bot imports it from `node:timers/promises`.
- Each variable in `.env.test` also has to be in the bot's Cloudflare config. The tests don't start otherwise.

### Code

- Keep small files with one function. In this repo, a file has the name of its main export.
- The kit compares `CustomId` classes with their `owns()` method because a test can load the same file twice. `instanceof` and `===` don't work then.
- We looked for packages that could replace our cookies, OAuth routes, and request checks, and didn't find one that does all we need.

## What the fake doesn't do

The last table in the guide's `testing-discord.mdx` has the important ones. These are smaller:

- The urls of uploaded files don't expire.
- The server doesn't have any boosts.
- A login works with any redirect url. Discord only accepts the ones in the Developer Portal.
- It doesn't send the bot a channel's threads when the bot gets access to that channel.
- On Workers, a request can use a stream or a `/tmp` file that another request created. Cloudflare doesn't allow that.
- It accepts any SKU on a premium button.
- It refuses `flags` as text. Discord converts it to a number.
- In a person's `rest` calls, the `me` of a reaction still describes the bot.
- A test can create more than 250 roles or 500 channels. The bot can't.
- It doesn't check the size of a message in bytes.
- It lets someone submit the same modal twice.
- It accepts text for a number option during autocomplete.
- `discord.restart()` only loads the bot's main file again. Variables at the top of other files keep their values.

## What we couldn't check

A bot can't test these on the real Discord. The rules come from the docs or from how the app works. If someone reports a mistake in one of them, they're probably right.

- who the bot can DM, and which error it gets when it can't
- everything about bots that people install on their own account
- paid features (entitlements)
- logging in with Discord
- removing or deleting a role that belongs to a bot. Discord refuses to give that role to someone, and we did record that
- the error for a reply without the `ReadMessageHistory` permission. The fake sends 50013, but the docs mention 160002
- replies to an ephemeral message
- ephemeral replies in an archived thread
- a click by a timed out member, or on a message in a server that the bot left. The fake sends both to the bot
- taking a channel out of its category when the bot only has `ManageChannels` in that channel. The fake refuses it
- creating a channel in a category that the bot can't see. The fake allows it because Discord lets the bot move one there
- a server's owner who leaves
- what happens to the bot's role when the bot leaves
- moving a webhook to another server
- posting in a forum with a webhook
- private threads in announcement channels
- long lists that come in pages, like bans and pins
- the highest number of roles, channels, and pins
