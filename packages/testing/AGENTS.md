# Working on the test kit

These rules are for people and coding agents who change `@seedcord/testing`. The root [`AGENTS.md`](../../AGENTS.md) and [`packages/AGENTS.md`](../AGENTS.md) also apply. npm doesn't get this file.

Three more files have the details. Open them when you need them:

- [`agents/DECISIONS.md`](agents/DECISIONS.md) lists what we already decided and why. Read it before you change the public API, and before you report something as a bug.
- [`agents/RECORDING.md`](agents/RECORDING.md) explains how to check what the real Discord does. Read it before you add or change a rule about Discord.
- [`agents/REVIEWS.md`](agents/REVIEWS.md) explains how to have your change reviewed by other agents. Read it once your change works and its tests pass.

---

## What the kit is for

The kit runs a real bot against a fake Discord. A coding agent can't open Discord, so these tests are how it finds out whether a bot works.

That gives us one rule above all others: **a broken bot has to fail its test, and a working bot has to pass.** The worst bug this package can have is a passing test for a broken bot.

We also expect this from the kit:

1. **The bot doesn't have any test code in it.** People write tests for their bot. They never write their bot for the tests. If your feature needs a line in the bot, find another way.
2. **Tests use the bot's own classes.** A test passes the bot's `CustomId`, modal, or emoji to the kit. Don't invent a second name for one of them.
3. **Tests read like what people do in Discord.** For example, `mod.slash('ban', …)` or `alice.in(channel).send('hi')`.
4. **People can always get past what the kit covers.** They can answer any request with `discord.route()`, send any event with `discord.dispatch()`, and read Discord's own objects through `data`. Testing a plugin, or adding another test tool, has to work the same way.
5. **The kit is strict.** The bot isn't an admin unless the test makes it one. A request fails the test if the fake doesn't support it. The kit never guesses an answer.
6. **Errors teach the kit.** An agent learns from types and error messages, so each message says what went wrong, where, and how to fix it.
7. **The kit covers what about 95% of bots need.** For anything rarer, people can use `discord.route()`. Add more when someone asks for it.
8. **The kit only handles Discord.** People already have tools for testing their database or another web service.
9. **The kit feels like the rest of seedcord.** That means classes, full types, and plain names. Don't copy code, rules, or names from another Discord test kit.

---

## Don't let the scope grow

This is the most common mistake here. **If every fix shows you two more gaps, your solution is too specific.** Stop fixing gaps one by one. Look for one general way that covers all of them, even the ones you haven't found.

Here's a real example. The fake listed every _new_ kind of component that needs Discord's v2 flag. Discord then added a menu, and the fake refused it because nobody had updated the list. Now the fake lists the _old_ kinds that work without the flag. That list never changes, so new kinds work right away.

Ask yourself these questions before you add something:

- **Can an existing method already do it?** Then improve its docs or its error message.
- **Is it only for one kind of component, event, or field?** Look for the general version. For example, `submit()` fills in every kind of modal input, so we don't need a method for checkboxes.
- **Will it need an update when Discord adds something?** Use Discord's API spec, or list the old things that don't change.
- **Does TypeScript already reject this mistake?** Then you usually don't need a check. Add one only if people make the mistake by accident and the test would still pass.
- **Do you have to change many files to add one endpoint?** Fix the structure first. A new endpoint should only need one new file, or one new line in a table.

Removing something that nobody needs is also good work.

---

## Where a rule about Discord comes from

Never write one from memory. Try these in order:

1. **Discord's API spec.** `vp run discord:spec` downloads it into `src/discord/spec`. It covers field types, limits, routes, and which component fits where. The `discord-spec` workflow runs it every Monday and opens a PR if something changed. When Discord adds something, run this first. You may not need to change any code. The spec is wrong in a few places, and `scripts/src/testing/specCorrections.ts` fixes those. The command fails if Discord changes one of them. Compare the new spec with our correction, then update or delete it.
2. **A package we already use,** like `discord-api-types`, `@discordjs/rest`, `es-toolkit`, or `@seedcord/utils`. If you need a new package, pick one that's well maintained and read how it works first.
3. **A test against the real Discord.** We save the real answers in `tests/discord/parity`, and the fake has to give the same ones. If a saved answer is different from Discord's docs, trust the saved answer.
4. **Discord's docs.** Use them when a bot can't test the rule. Then add the rule to the [list of things we couldn't check](agents/DECISIONS.md#what-we-couldnt-check).

---

## How the code is organized

<!-- prettier-ignore-start -->

| folder | what's in it |
| --- | --- |
| `src/actors` | the classes that a test uses, like `TestUser` and `TestChannel` |
| `src/connect` | the code that sends events and interactions to the bot |
| `src/discord` | the fake Discord: its data, its routes, and its rules |
| `src/session` | what one test needs: the running bot, the clock, the network, and the errors |
| `src/vitest` | the Vitest plugin |

<!-- prettier-ignore-end -->

A few things are hard to see from the code:

- People and the bot use the same routes in the fake, so you only write each rule once.
- `slash()` and `click()` return when the bot is done, or when it waits for another click. That code is in `Activity.ts`.
- `Views.ts` gives a test the same object each time it asks for the same person, role, or channel. `toContain()` needs that.
- The http bot's tests run twice, once on Node and once on Cloudflare's runtime. If you change `src/session` or `src/connect`, run the tests of every bot.
- Windows only runs in CI. Use the path helpers from `@seedcord/utils` because they work on every system.

---

## How to make a change

1. **Write a test that fails.** Put it with the example bot for its transport, in `tests/bots/*/tests`. People read those files as examples, so only use what a bot author would use. A test for one of Discord's rules belongs in `tests/discord/parity`. If a bot can't reach your code, test it in `tests`, in the folder that has the same name as in `src`.
2. **Fix the cause.** Find the line that writes the wrong value and fix it there. If you have to fix the same place twice, its design is wrong.
3. **Build the kit, then run everything.** The example bots use the built files. Without a new build, you're testing your old code.

    ```sh
    vp -C packages/testing run build
    vp -C packages/testing run tc
    vp -C packages/testing run lint
    vp -C packages/testing run test
    ```

4. **Run the tests on the oldest Node version that we support.** You can find it under `engines` in `package.json`. Older versions don't have every built-in.
5. **Run the tests on Bun, with the network blocked.** CI doesn't run Bun. The block makes sure that a mistake can't reach the real Discord. On a Mac, run this in `packages/testing`:

    ```sh
    sandbox-exec -p '(version 1)(allow default)(deny network-outbound (remote ip))(allow network-outbound (remote ip "localhost:*"))' \
        bun --bun node_modules/vitest/vitest.mjs run --project kit --project "gateway bot" --project "few intents bot" --project "http bot"
    ```

6. **Try the kit the way people install it.** Create a gateway bot, an http bot, and a Workers bot with `create-seedcord`, outside this repo. Pack the seedcord packages, install them there, and run some tests. This finds missing dependencies that the repo hides.
7. **Update the docs in the same change.** The next section shows where each thing belongs.
8. **Get it reviewed** the way [`agents/REVIEWS.md`](agents/REVIEWS.md) describes. Repeat until a review doesn't find any real problems.
9. **Run `vp run prePush`,** then report what you did. The maintainer reviews the change and commits it.

If a test only fails on a busy computer, don't spend hours on it. If it fails again and again, fix it.

---

## Where docs belong

- **README:** what the kit is, how to install it, one test, and a link to the guide.
- **Guide:** how to use the kit. The pages are `testing.mdx` and `testing-time.mdx` in `apps/guide/content/docs/tooling`. Load the `guide-voice` skill before you write, and look at the finished page in a browser.
- **TSDoc:** what one method does, when it throws, and an example.

The kit works in servers and in DMs, with gateway bots and with http bots. Make sure the docs show that. Be careful with short lists of features too because readers think that the list is complete.

---

## When you find a bug somewhere else

You'll find bugs in seedcord, Discord, discord.js, Vitest, or Bun. Reproduce the bug, then tell the maintainer how sure you are. Don't report it publicly, and don't fix seedcord in the same change unless they ask you to. The kit also shouldn't hide a bug in seedcord because the bot will have it in production.

---

## Safety

- Tests never contact the real Discord. Only the recorder does, and [`agents/RECORDING.md`](agents/RECORDING.md) has its rules.
- Never print or save a bot token. Don't open `.env` files.
- Never connect to a database that you didn't start.
- Never commit, publish, or make the package public without being asked.
