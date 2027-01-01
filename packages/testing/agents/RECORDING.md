# Checking what the real Discord does

The tests in `tests/discord/parity` send requests to the fake and compare its answers with saved ones. Those saved answers came from the real Discord. To record means to send a request to the real Discord and save its answer.

Record first, then write the rule, because guesses about Discord are often wrong.

## What you need

Ask the maintainer before you record. You need a bot token and up to three servers from them:

- In `PARITY_ADMIN_GUILD`, the bot is an admin. The recorder creates channels and roles there. The bot can't have any commands in that server because the recorder would delete them. If the bot has one there, the recorder stops before it changes anything.
- In `PARITY_LIMITED_GUILD`, the bot has few permissions. Only read things there, or send requests that Discord will refuse.
- In `PARITY_MANAGER_GUILD`, the bot isn't an admin, and its role has Manage Channels, Manage Roles, and Manage Webhooks. Only `permissions.test.ts` needs this server. The recorder takes the bot's permissions away in the channels that it creates because Discord doesn't check them for an admin.

Give the token to Node with `--env-file`, so it's never in your commands or their output. That file has to have it as `DISCORD_BOT_TOKEN`.

## Rules for the real servers

- Only use the private `testing-parity` channel that the recorder creates. Give that name to everything you create.
- Don't change anything that was there before: members, roles, channels, or global commands.
- Don't send DMs, and don't ping anyone.
- Don't try anything that could break the bot, like removing its own role.
- Don't save a server's name, icon, or members in a snapshot.
- Clean up after each run. List the channels, roles, emojis, and commands before and after, and check that both lists match.

## How to record

1. Add your case. Put a single request that Discord might refuse in `refusals.ts`. Put a series of requests in the `*Flows.ts` file that fits. If the bot has to be without a permission, use `permissionFlows.ts`.
2. Record only your new case. For one in `permissionFlows.ts`, set `PARITY_MANAGER_GUILD` in place of the other two servers. Run this in `packages/testing`:

    ```sh
    RECORD_DISCORD=1 PARITY_ADMIN_GUILD=<id> PARITY_LIMITED_GUILD=<id> node --env-file=<the bot's .env> \
        node_modules/vitest/vitest.mjs run tests/discord/parity --testTimeout=120000 --hookTimeout=60000 -t "<name of your case>"
    ```

3. Read the saved answer. Discord might have refused something else in your request, like a repeated custom id. If so, fix the request and record it again with `-u` at the end.
4. Run the tests without `RECORD_DISCORD`. Yours fails if the fake answers differently. Now fix the fake.

**Never use `-u` without `RECORD_DISCORD=1`.** It would replace Discord's answers with the fake's, and the tests would then pass for any mistake in the fake.

## What a bot can't check

A bot can't click a button, log in, or install itself for a person. Use Discord's docs for those, and add the rule to [this list](DECISIONS.md#what-we-couldnt-check). You can also ask the maintainer to try it by hand.
