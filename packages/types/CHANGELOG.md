# @seedcord/types

## 1.0.0-rc.1

No changes in this release.

## 1.0.0-rc.0

### 💥 Major (breaking)

- `subscribers`, `bot.interactions`, `bot.commands`, and a gateway bot's `bot.events` are now optional, and none of them takes `path: null` anymore. Delete `path: null`, and delete the whole key when nothing else is left in it. ([#500](https://github.com/seedcord/seedcord/pull/500))

## 0.18.0

### ✨ Minor

- A log sink's `dispose()` can now return a promise, and a node bot waits for it before it exits. `WinstonFileSink` uses this to finish writing its file. ([`a1566f9`](https://github.com/seedcord/seedcord/commit/a1566f96deb0b954caac2e0ce5e0ae03d673e238))
- Added `ContributedClass`, the type of the classes in a plugin's new `contributes` field. ([#484](https://github.com/seedcord/seedcord/pull/484))
- Added `KvVersionedDriver`, a `KvDriver` whose `setIf()` and `deleteIf()` change a key only while it still has the version that `getVersioned()` read. ([#493](https://github.com/seedcord/seedcord/pull/493))
- Added the `console` and `file` keys to `LoggerConfig` and to each channel's override. `ILogSink` now takes its `kind` as a type parameter, like `ILogSink<'console'>`, and `sinks` only takes sinks whose `kind` isn't `'console'`. ([#491](https://github.com/seedcord/seedcord/pull/491))

### 🩹 Patch

- Updated the license year to 2027 and added credits to the README. ([`4a1637a`](https://github.com/seedcord/seedcord/commit/4a1637a132fa7559cb0582437af284e60dfabf7b))

## 0.17.0

### 💥 Breaking

- The `health` log channel is now `server`. ([#472](https://github.com/seedcord/seedcord/pull/472))
- `port` and `healthCheck` are now one `server` block on gateway and node http bots, like `server: { port: 8080, health: '/healthz' }`. `healthCheck: false` becomes `server: { health: false }`, and `port: false` becomes `server: { port: false }`. A gateway bot's server now listens on port 3000 by default, where it used 6967. ([#472](https://github.com/seedcord/seedcord/pull/472))
- Removed `TypedOmit`, `TypedExclude`, and `TypedExtract` in favor of `Except`, `ExcludeStrict`, and `ExtractStrict` from `type-fest`. Removed `Tail` in favor of `ArrayTail` from `type-fest`. Removed `FilterUnionByProperty`, `StringStartsWith`, `StringEndsWith`, and `StringContains` in favor of TypeScript's `Extract`. ([#453](https://github.com/seedcord/seedcord/pull/453))

### ✨ Minor

- Added the `server.url` config key, for the address people reach the bot at. ([#472](https://github.com/seedcord/seedcord/pull/472))
- Added `bot.interactions.ephemeral`. Set it to `false` to make replies public by default. ([#459](https://github.com/seedcord/seedcord/pull/459), thanks [@camdzic](https://github.com/camdzic))
- Added the types for a plugin's `dispatchMembers`. ([#456](https://github.com/seedcord/seedcord/pull/456))

### 🩹 Patch

- `config.bot.emojis` now holds only the emojis that don't have a file in your emojis folder, and `EmojiMap` covers both. ([#474](https://github.com/seedcord/seedcord/pull/474))
- `InteractionsConfig` now has an `unhandled` field, typed by each transport as its own handler class. ([`26be090`](https://github.com/seedcord/seedcord/commit/26be0906bb63c31635b98b6dc231df94bb35a900))
- Reworded error messages, CLI output, and TSDoc in plainer English. ([#449](https://github.com/seedcord/seedcord/pull/449))
- Replaced hand-written types and helpers with the ones from `type-fest` and `es-toolkit`. ([#453](https://github.com/seedcord/seedcord/pull/453))

## 0.16.2

### 🩹 Patch

- `bus.on()`, `bus.once()` and `ILogSink.onLog` now take a callback that can return anything, so an async one no longer trips `no-misused-promises` and a one-liner like `(data) => seen.push(data)` still compiles. ([#442](https://github.com/seedcord/seedcord/pull/442))
- Removed the `node` field from `ILogSink` and the winston sinks, since nothing ever read it. ([#442](https://github.com/seedcord/seedcord/pull/442))

## 0.16.1

### 🩹 Patch

- Fixed `seedcord dev` losing a handler with no error when you saved it after Vite reloaded every module, like after adding a new dependency. Dev now asks for a restart when that reload happens, and it warns when a saved file loses its last handler. ([`a2f3de2`](https://github.com/seedcord/seedcord/commit/a2f3de280818e2eb23d9b75f9cadc8b9f845025c))

## 0.16.0

### 💥 Breaking

- `config.store` is now `config.kv`, and your handlers and plugins read it through `core.kv` and `this.kv`. Leave it out to keep everything in memory, or pass a `KeyvDriver`, an `UnstorageDriver`, or your own driver. Import `buildKey` from your transport package, and rename any plugin attached as `kv`. ([#429](https://github.com/seedcord/seedcord/pull/429))
- Plugin `init()`, `ready()`, `dispose()` and `onHmr()`, handler `execute()`, and middleware `after()` can now return without a promise. Code that calls one of them directly and chains `.then()` must `await` it or wrap it in `Promise.resolve()`. ([#424](https://github.com/seedcord/seedcord/pull/424), thanks [@lunaradev1](https://github.com/lunaradev1))

### ✨ Minor

- `reply()`, `update()`, and the other reply methods now take raw component json next to builders, like `{ type: 10, content: 'hi' }` or the components `@dressed/react` renders. ([`ba8d7d0`](https://github.com/seedcord/seedcord/commit/ba8d7d0dbc0822861f3152f30df66b8f541450cc))

### 🩹 Patch

- Added `seedcord make`, which writes new files from the Handlebars templates in your `templates` folder or in an installed plugin. It asks for each value the templates read. Your own helpers go under `make.helpers` in `seedcord.config.ts`. ([#425](https://github.com/seedcord/seedcord/pull/425))
- Fixed the `type-fest` types in the published declarations failing to resolve, since each package listed `type-fest` only as a dev dependency. ([`50db882`](https://github.com/seedcord/seedcord/commit/50db8827aca008f874bf60e5796a696c894056cc))

## 0.15.0

### 💥 Breaking

- Requires Node 24.22.1+ on 24.x or Node 26.12.1+ for the October 2026 security fixes. ([`cc7930b`](https://github.com/seedcord/seedcord/commit/cc7930b810b17be66cff49c6cd793b199ef752a3))
- Removed `RenameKey`. Use `RenameKeys` from type-fest, as in `RenameKeys<User, { oldKey: 'newKey' }>`. ([`42ecb35`](https://github.com/seedcord/seedcord/commit/42ecb35f66fade0c4b1bfa45541807d70f8ffe28))

### ✨ Minor

- Removed the `runtime` field from the bot config. Delete it from your config, and write `Seedcord` where you wrote `Seedcord<HttpServerConfig>`. ([#363](https://github.com/seedcord/seedcord/pull/363))

### 🩹 Patch

- An unknown fault now prints its whole stack in your terminal, since `errors.errorStack` defaults to `true`. Set `errorStack: false` for the one-line log. ([`2443eb9`](https://github.com/seedcord/seedcord/commit/2443eb9813945fcd8fd387411df7330676a2330e))

## 0.14.4

### 🩹 Patch

- Every package declares Bun 1.4.2 as its minimum in `engines`. ([`edbe71a`](https://github.com/seedcord/seedcord/commit/edbe71a8c8d5c9f20a2166f8848d2a638798c196))

## 0.14.3

### 🩹 Patch

- Fixed the delete event in `seedcord dev` leaving out `affectedModules`. It now lists the deleted file and every file that imported it. ([#356](https://github.com/seedcord/seedcord/pull/356))

## 0.14.2

### 🩹 Patch

- The README and the `discord-component-embed` doc comment examples now link the guide at `seedcord.org/guide` and the reference at `seedcord.org/docs`. ([#343](https://github.com/seedcord/seedcord/pull/343))
- Fixed the peer conflict that a bot on TypeScript 5.9 hit at install. The `typescript` peer now accepts 5.9, 6, and 7. ([#340](https://github.com/seedcord/seedcord/pull/340))

## 0.14.1

### 🩹 Patch

- The README tagline now reads "The whole Discord bot, typed end to end". ([`56f9eb8`](https://github.com/seedcord/seedcord/commit/56f9eb8d40c0c654530f950480820ae863441935))

## 0.14.0

### ✨ Minor

- Added `commands.guilds`. Every `@RegisterCommand()` command deploys to the ids you list there. ([#316](https://github.com/seedcord/seedcord/pull/316))

## 0.13.0

### ✨ Minor

- Added `dispatchId` to every bus key a dispatch publishes, and `dispatch.id` to the bag behind it. A fault used to carry no way back to the dispatch that raised it, so pairing one with its `interactionDispatched` meant guessing from the route and the clock. Key a store on it to line up a dispatch, its writes, and its faults. ([#311](https://github.com/seedcord/seedcord/pull/311))
- Added `DispatchState` and `DispatchBag`. Declare a key on `DispatchState`, then every handler, middleware, gate, and card can read it through `this.dispatch`. ([#310](https://github.com/seedcord/seedcord/pull/310))

## 0.12.0

### 💥 Breaking

- A shutdown that used to run more than 25 seconds now stops there and skips the rest. This will most likely affect no one. ([#309](https://github.com/seedcord/seedcord/pull/309))

    Added `lifecycle.shutdownDeadline`, a cap on the whole shutdown, 25000ms by default. A shutdown that interrupts a slow startup waits for that startup out of the same budget. A deadline that is zero, negative, or not finite throws `LifecycleInvalidShutdownDeadline`.

## 0.11.0

### 💥 Breaking

- Every shared symbol key now reads `seedcord:` plus kebab-case. Plugin service metadata moved to the same global registry the core keys use. Make sure to update your packages together! You don't need to change any code for this. ([#301](https://github.com/seedcord/seedcord/pull/301))

## 0.10.1

### 🩹 Patch

- `CustomId` moved to `@seedcord/custom-id`. Core still exports it under the same name. The new `setCustomIdErrors` swaps the card a stale or corrupt button shows. ([#299](https://github.com/seedcord/seedcord/pull/299))

## 0.10.0

### ✨ Minor

- `errors.catchProcessErrors` reports a throw that escaped every handler, and defaults on. The bot keeps running after a rejection. An uncaught exception runs the coordinated shutdown and exits 1. ([#293](https://github.com/seedcord/seedcord/pull/293))

### 🩹 Patch

- Hide the internals that were already marked internal. `core.shutdown` and `core.startup` carry `addTask` alone, `core.bus` carries `publish` and the listener methods, and `core.bot` drops the controllers and the lifecycle calls. The http transport's `Core` declares the two lifecycle members, and a core built by `createSeedcord` throws from either one. ([#296](https://github.com/seedcord/seedcord/pull/296))

## 0.9.1

### 🩹 Patch

- Updated TSDoc reference generation. ([`1d2f1e3`](https://github.com/seedcord/seedcord/commit/1d2f1e3))

## 0.9.0

### 💥 Breaking

- `paint` now comes from `@seedcord/errors`, and `ILogSink`, `LogLevel`, `LogRecord`, `LogSinkHandle`, `LoggerConfig`, `LoggerChannelId`, and `FrameworkChannel` now come from `@seedcord/types`. `@seedcord/logger` no longer re-exports them. Both transports still expose every one of these. ([`e11cbb3`](https://github.com/seedcord/seedcord/commit/e11cbb3))

### 🩹 Patch

- These packages now ship ESM only. `eslint-plugin-discordjs` keeps its CommonJS build. ([`f39cde0`](https://github.com/seedcord/seedcord/commit/f39cde0))
- Use `#` instead of `@` for tsconfig path aliases. ([`a259cdc`](https://github.com/seedcord/seedcord/commit/a259cdc))
- Rewrote package descriptions for all packages. Also added keywords. ([`a8d7b5f`](https://github.com/seedcord/seedcord/commit/a8d7b5f))
- Every package now declares Apache-2.0 along with its homepage, issue tracker, author, and funding link. ([`660a94d`](https://github.com/seedcord/seedcord/commit/660a94d))
- Every package now has a README describing that package, with badges and an install line. Seven of them previously shipped a copy of the root README that named no package at all. ([`c50ad6c`](https://github.com/seedcord/seedcord/commit/c50ad6c))

## 0.8.2

### 🩹 Patch

- Update comments ([`272b729`](https://github.com/seedcord/seedcord/commit/272b729))

## 0.8.1

### 🩹 Patch

- Bump deps. ([#228](https://github.com/seedcord/seedcord/pull/228))
- `seedcord dev` exposes an http bot's interactions server through the `tunnel` dev config field. `true` opens a cloudflared quick tunnel and writes the interactions endpoint on every run. An https URL is one you already serve, and the CLI checks it reaches the bot, writes the endpoint when the stored value differs, then leaves it in place. ([#230](https://github.com/seedcord/seedcord/pull/230))
- Set all packages' node floor to LTS. ([#228](https://github.com/seedcord/seedcord/pull/228))

## 0.8.0

### 💥 Breaking

- Node 24.3 or newer is required. ([`789f17a`](https://github.com/seedcord/seedcord/commit/789f17a))
- `Config` gains `logger`, `store`, and `runtime`. ([`789f17a`](https://github.com/seedcord/seedcord/commit/789f17a))

    **BREAKING:** `Config` drops `shutdownEnabled` and `healthCheck`, which each transport config now declares. `clientOptions` and `events` move to `GatewayBotConfig` in `@seedcord/gateway`.

- `ILogger` levels are `error`, `warn`, `info`, `debug`, and `trace`. `http`, `verbose`, and `silly` are gone. ([`789f17a`](https://github.com/seedcord/seedcord/commit/789f17a))
- `@seedcord/types` no longer depends on discord.js. `ReplyResponse` and its parts are structural types over `discord-api-types`. ([`789f17a`](https://github.com/seedcord/seedcord/commit/789f17a))

    **BREAKING:** `ReplyFile` is now `{ data: Uint8Array; name: string; description?; title? }`, which sends on either transport. the Gateway transport does still accept Djs' `AttachmentBuilder` though.

### 🩹 Patch

- Raise discord.js to `^14.27.0`, `@discordjs/rest` to `^2.6.2`, and discord-api-types to `^0.38.50`. ([`789f17a`](https://github.com/seedcord/seedcord/commit/789f17a))

## 0.7.2-next.0

### 🩹 Patch

- Decouple HMR from vite's `import.meta.hot` behind a typed `DevChannel`. Drop the `HmrModuleHandler` `name` option where you construct the handler, it was only an internal cache key and is no longer accepted. ([#163](https://github.com/seedcord/seedcord/pull/163))

## 0.7.1

### 🩹 Patch

- mark some exports as internal so they don't show up in the docs ([#152](https://github.com/seedcord/seedcord/pull/152))
- update LICENSE copyright year ([#152](https://github.com/seedcord/seedcord/pull/152))

## 0.7.0

### ✨ Minor

- Type configured emojis precisely. `seedcord codegen` now writes an `EmojiMap` block that tags each key `'application'` or `'guild'`, and `Emojis.X` (and `bot.emojis.X`) resolves to the exact `ApplicationEmoji` or `GuildEmoji` rather than the union. Configure `config.bot.emojis` with the new `EmojiConfig` type and run `seedcord codegen`, you no longer hand-write the `EmojiMap` augmentation. The generated file is renamed from `command-registry.gen.ts` to `seedcord-gen.d.ts`, so delete the old file and re-run `seedcord codegen`. ([#147](https://github.com/seedcord/seedcord/pull/147))

## 0.6.0

### ✨ Minor

- Move error handling from the per-method `@Catchable`/`@EventCatchable` decorators to one controller boundary that catches every throw across the interaction and event lifecycle (middleware, construct, gate phase, execute). ([#143](https://github.com/seedcord/seedcord/pull/143))

    - A `Notice` renders through `ReplySender`, a reporting `Notice` and a raw error publish to `handledException`/`unknownException`, and a `Silence` stops silently. Events are report-only and never auto-reply.
    - Removes `@Catchable`, `@EventCatchable`, and the `setBreak`/`setErrored`/`shouldBreak`/`hasErrors` handler flags. Throw a `Silence` to stop a handler without a reply.
    - The default handled-exception subscriber requires the `HANDLED_EXCEPTION_WEBHOOK_URL` env var at boot.
    - `FaultSource` gains an `event` arm. Duplicate faults are throttled to one report per minute per route.
    - `ignoreCustomIds` is now `CustomIdMatcher[]`, matched against the raw customId. Adds `errors.ignoreApiCodes` and `errors.ignoreEventApiCodes` (both empty by default, so a handler's own discord.js api error reports).

- Rework the error model around one base class and one reply shape. ([#143](https://github.com/seedcord/seedcord/pull/143))

    - `CustomError` is renamed to `Notice`, the abstract base you extend and throw. The `emit` field is renamed to `report`. The `response` field (a `readonly EmbedBuilder`) is replaced by a `render(ctx)` method that returns a `ReplyResponse`.
    - `ReplyResponse` is a new public type in `@seedcord/types`, a v2 reply shape of `components` plus optional `allowedMentions` and `files`. Discord's components-v2 flag forbids `content`, `embeds`, `stickers`, and `poll`. `RenderContext` is the new render argument.

    To migrate, rename `CustomError` to `Notice`, rename `emit` to `report`, and replace the `response` field with a `render(ctx)` method returning a `ReplyResponse`.

- Rename the cooldown store and land the gate leaf prep. ([#143](https://github.com/seedcord/seedcord/pull/143))

    - In `@seedcord/services`, `CooldownManager` is renamed to `RateLimiter` (`CooldownWindow` and `CooldownResult` become `RateLimitWindow` and `RateLimitResult`), and the `@seedcord/services/internal` subpath is removed. The throw-based `check()` API becomes `hit(key, { delay, limit? })`.
    - In `seedcord`, the store is reached at `core.rateLimiter`.
    - In `@seedcord/utils`, add `parseDuration`, the `ValidDuration` template type, and `toEpochSeconds`.
    - In `@seedcord/types`, add `Config.ownerIds` and the `Epoch` types (`EpochMs` and `EpochSec`).

## 0.5.0

### 💥 Breaking

- Add end-to-end typed context menus. Author a context-menu command as a plain discord.js `ContextMenuCommandBuilder`, run `seedcord codegen` to emit committed `UserContextMenuRegistry` and `MessageContextMenuRegistry` augmentations, then handlers extend `ContextMenuHandler<ApplicationCommandType.User>` or `ContextMenuHandler<ApplicationCommandType.Message>` and read `this.target`, a `User` for a user menu or a `Message` for a message menu, plus `this.targetMember` on user menus. `@ContextMenuRoute(ApplicationCommandType.Message, 'Report Message')` checks the name against its kind's registry and is cross-checked against the handler generic both directions, so a typo or a kind mismatch is a compile error. The two registries stay separate because Discord allows a user command and a message command to share a name. ([#139](https://github.com/seedcord/seedcord/pull/139))
    - Warn at boot for any registered context-menu command with no handler, parallel to the slash route guard.
    - **BREAKING:** `@ContextMenuRoute` now takes `(ApplicationCommandType.User | ApplicationCommandType.Message, ...names)` rather than `('user' | 'message', string | string[])`, and a context-menu handler extends the new `ContextMenuHandler` base rather than `InteractionHandler`.
    - **BREAKING:** `seedcord codegen` writes `command-registry.gen.ts` rather than `slash-registry.gen.ts`, since one file now holds the slash and context-menu registries. Delete the old file and re-run `seedcord codegen`.

- Add end-to-end typed slash commands. Author commands as plain discord.js builders, run `seedcord codegen` to read each command's `toJSON()` and emit a committed `declare module 'seedcord'` registry, then handlers extend the new `SlashHandler<'route'>` base and read `this.options`. Options are typed off the registry, a required option drops the null, choices narrow to their literal union, and only the getters for kinds a command actually uses appear. A handler bound to several commands branches with `this.match`, each arm typed for its own route. ([#139](https://github.com/seedcord/seedcord/pull/139))
    - `seedcord codegen --check` regenerates in memory and exits non-zero, naming the fix, when the committed registry is stale.
    - `@SlashRoute` is cross-checked against the handler generic, so `@SlashRoute('ban', 'kick')` on `SlashHandler<'ban' | 'kick'>` compiles while listing fewer or more routes than the handler declares is a compile error. Route strings are autocompleted off the generated registry.
    - **BREAKING:** slash handlers now extend `SlashHandler<'route'>` instead of `InteractionHandler<ChatInputCommandInteraction>`, and `@SlashRoute` requires a `SlashHandler`. Read options through `this.options` rather than the raw `this.event.options`.

- Move the HMR types (`HmrEventType`, `HmrUpdateEvent`, `HmrAware`, and the framework/CLI event maps) from `@seedcord/cli` to `@seedcord/types/internal`. `seedcord` and `@seedcord/plugins` imported them only as types but listed `@seedcord/cli` in their runtime `dependencies`, which pulled the CLI and its Ink, React, Vite, and tsx tree into every install. Both now read the types from `@seedcord/types` and drop `@seedcord/cli` from their dependencies, so installing `seedcord` no longer installs the CLI. ([#139](https://github.com/seedcord/seedcord/pull/139))
    - **BREAKING:** the HMR types are no longer re-exported from `@seedcord/cli` and the `@seedcord/cli/vite-hmr` subpath is removed. Import these types from `@seedcord/types` instead. The Vite `CustomEventMap` augmentation stays internal to the framework and the CLI.

- Add a typed autocomplete handler. Extend `AutocompleteHandler<'route'>`, branch on the focused field with `this.match`, and each arm receives the focused partial value plus a `respond` pinned to that field's choice type, so a mismatched choice value is a compile error and a missing field arm is a compile error. The focused field set comes from the options that called `setAutocomplete(true)`, which `seedcord codegen` records in the registry. ([#139](https://github.com/seedcord/seedcord/pull/139))
    - Read already-entered sibling options through `this.options`, restricted to the kinds Discord resolves during autocomplete (string, integer, number, boolean) and every read returns `T | null` since a sibling is partial while the user is still typing. The focused value is always a string, even for an integer or number option, because Discord delivers the partial input unparsed. One handler can serve several commands with `@AutocompleteRoute('search', 'find')`, and `this.route` reports which one fired.
    - **BREAKING:** `AutocompleteHandler` is now generic over its command route(s) and `@AutocompleteRoute` takes command routes only, replacing the previous per-field `(commandRoutes, focusedFields)` registration that registered one handler per field. Branch on the focused field with `this.match` instead.

## 0.4.0

### 💥 Breaking

- rename `Effects` → pub-sub bus. `core.effects.emit` → `core.bus.publish`. `EffectsHandler` → `Subscriber`. `@RegisterEffect` → `@Subscribe`. `Effects` augmentation interface → `Subscriptions`. config key `effects` → `subscribers`. `EffectsConfig` → `SubscribersConfig`. ([`a34366b`](https://github.com/seedcord/seedcord/commit/a34366b))
- drop unused utility types from `@seedcord/types` (`AnyFunction`, `AnyAsyncFunction`, `PartialExcept`, `RequiredExcept`, `ReadonlyExcept`, `EnsureUndefinedForOptionalProps`, `StrictUnion`, `ReadonlyRecord`, `PartialRecord`). Migrate in-repo `TypedOmit` consumers to `Except` from `type-fest`. ([`a34366b`](https://github.com/seedcord/seedcord/commit/a34366b))
- Move the non-secret startup settings from environment variables into the runtime config. `botColor`, `shutdownEnabled`, `healthCheck` (`port`/`path`/`host`), and `notifications.developerUsername` are now set through `new Seedcord({ ... })` instead of `DEFAULT_BOT_COLOR`, `SHUTDOWN_IS_ENABLED`, `HEALTH_CHECK_PORT`/`PATH`/`HOST`, and `DEVELOPER_DISCORD_USERNAME`. Secrets (bot token, exception webhook URL, Mongo URI) stay in the environment. ([`7308d36`](https://github.com/seedcord/seedcord/commit/7308d36))

    The bot color is applied when a component is used rather than when it is constructed, so a configured color reaches every component regardless of construction order, and any `ColorResolvable` (hex string, number, named color, or RGB tuple) works. The default health-check port is 6967.

    **BREAKING:** the framework no longer reads those four environment variables; move their values into the config object passed to `new Seedcord(...)`. The internal `hexToNumber` helper and its `UtilHexInputType` / `UtilHexInvalid` error codes are removed.

### ✨ Minor

- Reclassify singleton runtime dependencies as peer dependencies so a consumer resolves a single shared instance. ([`5e4bf42`](https://github.com/seedcord/seedcord/commit/5e4bf42))
    - `seedcord`: `discord.js` and `reflect-metadata` are now required peer dependencies.
    - `@seedcord/plugins`: `mongoose`, `pg`, and `kysely` are optional peer dependencies (install only the backend your plugin uses); `reflect-metadata` and `seedcord` are required peers.
    - `@seedcord/types`: `discord.js` is now an optional peer dependency.
    - `@seedcord/services` and `@seedcord/utils`: `type-fest` moved to `devDependencies` (its types are inlined into the published declarations).

- most packages were exporting more than what they should be exporting and now have smaller imports as they should ([`7e6d80e`](https://github.com/seedcord/seedcord/commit/7e6d80e))

### 🩹 Patch

- export "version" variable with the actual semantic version of each package ([`225977a`](https://github.com/seedcord/seedcord/commit/225977a))
- build pipeline migrated from `tsup` to `tsdown`. each published package now ships `dist/index.d.mts` + `dist/index.d.cts` (cjs is a one-line re-export stub) with a per-condition `exports` map. source-level public API unchanged. `@seedcord/tsup-config` renamed to `@seedcord/tsdown-config` and made private. ([`fe77998`](https://github.com/seedcord/seedcord/commit/fe77998))
- bump peer floor: typescript `^6.0.3`, node `^22.13`. shared `tsconfig/base.json` now sets `esModuleInterop: true` and `types: ["node"]` for ts6's removed implicit defaults. no public API changes. ([`fe77998`](https://github.com/seedcord/seedcord/commit/fe77998))

## 0.3.5

### 🩹 Patch

- bump general dependencies ([`f8fbe70`](https://github.com/seedcord/seedcord/commit/f8fbe70))

## 0.3.4

### 🩹 Patch

- bump deps ([`1d8986b`](https://github.com/seedcord/seedcord/commit/1d8986b))

## 0.3.3

### 🩹 Patch

- bump deps (mainly djs to 14.24.2)

## 0.3.2

### 🩹 Patch

- bump discord.js version to latest

## 0.3.1

### 🩹 Patch

- bump deps, update djs to 14.24.0, make file_upload available in BuilderComponent ([`aaa59b7`](https://github.com/seedcord/seedcord/commit/aaa59b7))

## 0.3.0

### 💥 Breaking

- some utility types were renamed and some were moved to different packages ([#56](https://github.com/seedcord/seedcord/pull/56))

### ✨ Minor

- lots of new utility types for various uses ([#56](https://github.com/seedcord/seedcord/pull/56))

### 🩹 Patch

- improve type exports and tsdoc ([#56](https://github.com/seedcord/seedcord/pull/56))
- new function called filterCirculars that cleans up objects with circular refs new ILogger interface defining logging methods for various log levels so packages that would normally have a circular dependency on services can just depend on types instead ([#56](https://github.com/seedcord/seedcord/pull/56))

## 0.2.2

### 🩹 Patch

- set up project-wide ci/cd ([#47](https://github.com/seedcord/seedcord/pull/47))
- bump deps ([`31d1a56`](https://github.com/seedcord/seedcord/commit/31d1a56))

## 0.2.1

### 🩹 Patch

- bump deps

## 0.2.0

### ✨ Minor

- update export settings (BREAKING)

## 0.1.4

### 🩹 Patch

- bump deps ([`8a7591a`](https://github.com/seedcord/seedcord/commit/8a7591a))

## 0.1.3

### 🩹 Patch

- move IDocument type export to the plugins package

## 0.1.2

### 🩹 Patch

- cleanup package files and bump deps ([`5ac7d83`](https://github.com/seedcord/seedcord/commit/5ac7d83))

## 0.1.1

### 🩹 Patch

- update tsdoc to use correct tags ([`ae9f9b5`](https://github.com/seedcord/seedcord/commit/ae9f9b5))

## 0.1.0

### ✨ Minor

- publish types too ([`d9e2a50`](https://github.com/seedcord/seedcord/commit/d9e2a50))

### 🩹 Patch

- fix repository url in package.json ([#19](https://github.com/seedcord/seedcord/pull/19))
- Added eslint for TSDoc ([#22](https://github.com/seedcord/seedcord/pull/22))
- add LICENSE to all package roots ([#19](https://github.com/seedcord/seedcord/pull/19))
- add TSDoc to almost everything ([#19](https://github.com/seedcord/seedcord/pull/19))
