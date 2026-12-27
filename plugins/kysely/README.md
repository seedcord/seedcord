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

[![npm](https://img.shields.io/npm/v/@seedcord/plugin-kysely?style=flat-square&label=npm&labelColor=1f1f1f&color=c8341f)](https://www.npmjs.com/package/@seedcord/plugin-kysely) [![node](https://img.shields.io/node/v/@seedcord/plugin-kysely?style=flat-square&label=node&labelColor=1f1f1f&color=4d7d33)](https://nodejs.org) [![bun](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2Fseedcord%2Fseedcord%2Fnext%2Fplugins%2Fkysely%2Fpackage.json&query=%24.engines.bun&style=flat-square&label=bun&labelColor=1f1f1f&color=fbf0df)](https://bun.com) [![license](https://img.shields.io/npm/l/@seedcord/plugin-kysely?style=flat-square&label=license&labelColor=1f1f1f&color=f8f6e8)](LICENSE)

</div>

## About

`@seedcord/plugin-kysely` connects a seedcord bot to a SQL database through Kysely. You pass it the Kysely dialect for your database, like SQLite, Postgres, or MySQL. It opens the connection when the bot starts, runs your migrations, loads your service classes, and closes the connection when the bot shuts down. Handlers can reach each service through `this.core`. You declare your database schema once, and Kysely types every query from it.

Install it when your bot stores data in a SQL database. It works with a gateway bot and with an http bot on your own server. On a Cloudflare Workers bot, attaching it is a compile error.

seedcord finally has a release candidate! The framework is very stable now, though you may need to change your bot if we find things that need small breaking fixes. The changelog will have everything you need to safely update your bot.

## Installation

Install the plugin, Kysely, and the driver for your database. For SQLite through `better-sqlite3`:

```sh
pnpm add @seedcord/plugin-kysely kysely better-sqlite3
```

To use Node's built-in `node:sqlite` without a driver, wrap a `DatabaseSync` with the plugin's `nodeSqlite()`.

## Usage

Attach the plugin in `bot.ts`. Read it from `this.core` in a handler, under the key you pass:

```ts
// bot.ts
import { Seedcord } from '@seedcord/gateway';
import { Kysely } from '@seedcord/plugin-kysely';
import Database from 'better-sqlite3';
import { GatewayIntentBits } from 'discord.js';
import { SqliteDialect } from 'kysely';

export default new Seedcord({
    bot: {
        clientOptions: { intents: [GatewayIntentBits.Guilds] },
        interactions: { path: './handlers' },
        commands: { path: './commands' }
    }
}).attach('sql', Kysely, {
    path: './services',
    dialect: () => new SqliteDialect({ database: new Database('bot.db') }),
    migrations: { path: './migrations' }
});
```

`dialect` is a function because `seedcord codegen` and `seedcord build` import `bot.ts` without starting the bot. The plugin calls it when the bot starts, so neither command opens your database.

Each file in `services/` holds a service for one table. `AppDatabase` is the interface you write that lists your tables:

```ts
// services/Users.ts
import { KyselyService, RegisterKyselyService } from '@seedcord/plugin-kysely';

import type { AppDatabase } from '../database';

@RegisterKyselyService('users')
export class Users extends KyselyService<'users'> {
    public async findByUserId(userId: string) {
        return this.db.selectFrom(this.table).selectAll().where('user_id', '=', userId).executeTakeFirst();
    }
}

declare module '@seedcord/plugin-kysely' {
    interface KyselyDatabase {
        schema: AppDatabase;
    }
}
```

Run `seedcord codegen` after you add or rename a service. It adds the service's key to `KyselyServices`, the type behind the decorator and `core.sql.services`. Then call `await this.core.sql.services.users.findByUserId(this.user.id)` from a handler. The [Kysely guide](https://seedcord.org/guide/plugins/kysely/) covers the options, other databases, the schema, services, and migrations.

---

<p align="center"><sub>Built by <a href="https://github.com/materwelonDhruv">@materwelonDhruv</a></sub></p>
