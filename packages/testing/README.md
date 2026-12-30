<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://cdn.seedcord.org/assets/wordmark-dark.webp" />
    <img src="https://cdn.seedcord.org/assets/wordmark-light.webp" alt="seedcord" width="440" />
  </picture>
</div>

<div align="center">
  <h3>The whole Discord bot, typed end to end</h3>
  <a href="https://seedcord.org">Website</a> ·
  <a href="https://seedcord.org/guide/">Guide</a> ·
  <a href="https://seedcord.org/docs">Reference</a> ·
  <a href="https://seedcord.org/chat/">Discord</a>
</div>

<br />

<div align="center">

[![npm](https://img.shields.io/npm/v/@seedcord/testing?style=flat-square&logo=npm&logoColor=c8341f&label=&labelColor=1f1f1f&color=c8341f)](https://www.npmjs.com/package/@seedcord/testing) [![node](https://img.shields.io/node/v/@seedcord/testing?style=flat-square&label=node&labelColor=1f1f1f&color=4d7d33)](https://nodejs.org) [![license](https://img.shields.io/npm/l/@seedcord/testing?style=flat-square&label=license&labelColor=1f1f1f&color=f8f6e8)](LICENSE)

</div>

## About

`@seedcord/testing` runs your whole bot in Vitest on a fake Discord. Your tests use the bot the way people do, in servers and in DMs, and check what it did. The fake follows Discord's rules, so a ban without the right permission fails with the same error code that Discord sends.

You or your coding agent can try the bot this way without a token or a second account. The fake works with a gateway bot, with an http bot on your own server, and with an http bot on Cloudflare Workers.

This package is in beta, so a minor version can break your tests. Each release's changelog says what changed and how to update.

## Installation

```sh
pnpm add -D @seedcord/testing vitest
```

A bot on Cloudflare Workers also needs `@cloudflare/vitest-plugin`. Its tests run in workerd, the same runtime that it's deployed to.

## Usage

Add the plugin to your Vitest config, beside `seedcord.config.ts`:

```ts
// vitest.config.ts
import { seedcord } from '@seedcord/testing/vitest';
import { defineConfig } from 'vitest/config';

export default defineConfig({ plugins: [seedcord()] });
```

Then add `"tests/**/*.ts"` to the `include` list in your `tsconfig.json`, so your editor can complete your bot's command names in your tests.

Now you can write a test. `test` gives you a server called `guild`, with your bot already in it:

```ts
// tests/ban.test.ts
import { test } from '@seedcord/testing';
import { expect } from 'vitest';

test('bans a member after a confirm', async ({ guild }) => {
    guild.bot.grant('BanMembers');
    const mod = guild.member('mod', { permissions: ['BanMembers'] });
    const spammer = guild.member('spammer');

    const prompt = await mod.slash('ban', { target: spammer });
    expect(prompt.text).toContain('Ban spammer?');

    await mod.click(prompt, 'Confirm');
    expect(spammer.inServer).toBe(false);
});
```

`slash()` and `click()` return once your bot has answered, so you never have to wait for a reply yourself. Each test gets a new bot and a new server.

Check out the [testing guide](https://seedcord.org/guide/tooling/testing/) for more details on how to test your bot.

---

<p align="center"><sub>Built by <a href="https://github.com/materwelonDhruv">@materwelonDhruv</a></sub></p>
