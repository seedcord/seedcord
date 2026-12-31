# @seedcord/plugin-mongoose

## 0.10.0

### ✨ Minor

- Fixed `_id` typed as a string on service documents. Mongoose stores a `Types.ObjectId` there, so call `toHexString()` where you need a string. A document interface doesn't need to extend `MongooseDocument` anymore, and a schema with string ids declares `_id: string` in its interface. ([#508](https://github.com/seedcord/seedcord/pull/508), thanks [@camdzic](https://github.com/camdzic))
- Raised the oldest `mongoose` version that the plugin supports to 9.13.6. Update your bot's copy if it's older. ([#518](https://github.com/seedcord/seedcord/pull/518))

### 🩹 Patch

- Updated the package keywords on npm. ([`af34bb5`](https://github.com/seedcord/seedcord/commit/af34bb538358e74637130f47cabf629515fdfc54))

#### 📦 Seedcord packages

- `@seedcord/errors` 1.0.0-rc.1 → 1.0.0
- `@seedcord/utils` 1.0.0-rc.1 → 1.0.0
- `@seedcord/logger` 1.0.0-rc.1 → 1.0.0
- `@seedcord/types` 1.0.0-rc.1 → 1.0.0

## 0.9.1-rc.0

### 🩹 Patch

#### 📦 Seedcord packages

- `@seedcord/errors` 0.25.1 → 1.0.0-rc.0
- `@seedcord/core` 0.25.1 → 1.0.0-rc.0
- `@seedcord/utils` 0.25.1 → 1.0.0-rc.0
- `@seedcord/logger` 0.25.1 → 1.0.0-rc.0
- `@seedcord/types` 0.25.1 → 1.0.0-rc.0

## 0.9.0

### ✨ Minor

- Other plugins can now add tasks or services for this plugin to load by listing them in their new `contributes` field. `Task`, `KyselyService`, and `MongooseService` now have a public `core` so those classes can call `Plugin.of(this)`. ([#484](https://github.com/seedcord/seedcord/pull/484))

### 🩹 Patch

- Updated the license year to 2027 and added credits to the README. ([`4a1637a`](https://github.com/seedcord/seedcord/commit/4a1637a132fa7559cb0582437af284e60dfabf7b))

#### 📦 Seedcord packages

- `@seedcord/types` 0.18.0-next.0 → 0.18.0
- `@seedcord/logger` 0.8.0-next.0 → 0.8.0
- `@seedcord/errors` 0.17.0-next.0 → 0.17.0
- `@seedcord/utils` 0.10.1-next.1 → 0.10.1

## 0.8.2-next.1

### 🩹 Patch

- `init()` is now marked `override` as `init()` is optional on `Plugin` in `@seedcord/core`. ([`b38e7c5`](https://github.com/seedcord/seedcord/commit/b38e7c549022e684a636757ee89538f2318e55e2))

## 0.8.2-next.0

### 🩹 Patch

#### 📦 Seedcord packages

- `@seedcord/types` 0.17.0 → 0.18.0-next.0
- `@seedcord/logger` 0.7.0 → 0.8.0-next.0
- `@seedcord/errors` 0.16.1 → 0.17.0-next.0
- `@seedcord/utils` 0.10.0 → 0.10.1-next.0
- `@seedcord/core` 0.14.1 → 0.15.0-next.0

## 0.8.1

### 🩹 Patch

#### 📦 Seedcord packages

- `@seedcord/core` 0.14.0 → 0.14.1

## 0.8.0

### 💥 Breaking

- The services folder option is now `path`, matching `interactions: { path }` in the bot config, and Kysely's `migrations.dir` is now `migrations.path`. Rename `dir` to `path` in your `attach` options. ([#465](https://github.com/seedcord/seedcord/pull/465))

### ✨ Minor

- The plugin now needs `@seedcord/core` 0.14 or newer. ([#456](https://github.com/seedcord/seedcord/pull/456))
- `@seedcord/plugin-mongoose` now needs `mongoose` 9.12 or newer, and `@seedcord/plugin-kysely` needs `kysely` 0.29.8 or newer. ([#465](https://github.com/seedcord/seedcord/pull/465))

### 🩹 Patch

- `PluginConnectionFailed` now includes the driver's error, like `connect ECONNREFUSED 127.0.0.1:5432`, and the option to check. ([#465](https://github.com/seedcord/seedcord/pull/465))
- Fixed two service classes registered under the same key replacing each other. Startup and `seedcord codegen` now throw `CoreDuplicateName` with both class names. ([#465](https://github.com/seedcord/seedcord/pull/465))
- Fixed `connection` reading `undefined` before `init()`, and on Mongoose the closed connection after `dispose()`. Both now throw `PluginNotReady`, the same as `services`. ([#465](https://github.com/seedcord/seedcord/pull/465))
- Fixed a bot with an unreachable MongoDB failing startup with `LifecycleTaskTimeout` before the driver could report why. The plugin now gives up on finding a server after 10 seconds, so `init()` throws `PluginConnectionFailed` with the driver's reason, and `connectionOptions.serverSelectionTimeoutMS` still overrides it. ([`0520bdc`](https://github.com/seedcord/seedcord/commit/0520bdc85dab46972c95068a9068b4ba9ed80248))
- Reworded error messages, CLI output, and TSDoc in plainer English. ([#449](https://github.com/seedcord/seedcord/pull/449))
- The plugin now logs a warning for an exported class in `path` that extends its service base but isn't decorated. It used to skip that class without saying anything. ([#465](https://github.com/seedcord/seedcord/pull/465))

#### 📦 Seedcord packages

- `@seedcord/errors` 0.16.0-next.1 → 0.16.0
- `@seedcord/utils` 0.10.0-next.1 → 0.10.0
- `@seedcord/types` 0.17.0-next.1 → 0.17.0
- `@seedcord/logger` 0.7.0-next.1 → 0.7.0

## 0.7.1

### 🩹 Patch

- Fixed a service that a barrel file re-exports being built twice at startup. Both plugins now need `@seedcord/core` 0.13 or later. ([#444](https://github.com/seedcord/seedcord/pull/444))

#### 📦 Seedcord packages

- `@seedcord/types` 0.16.1 → 0.16.2
- `@seedcord/logger` 0.6.0 → 0.6.1
- `@seedcord/errors` 0.15.0 → 0.15.1
- `@seedcord/utils` 0.9.1 → 0.9.2

## 0.7.0

### ✨ Minor

- `seedcord codegen` now fills in `MongooseServices` and `KyselyServices` from your decorated service classes. You can delete the `declare module` blocks that list your services. ([#426](https://github.com/seedcord/seedcord/pull/426))

### 🩹 Patch

- Updated some documentation. ([`bb8ee7c`](https://github.com/seedcord/seedcord/commit/bb8ee7cfcfedf4b70765ca547f191b68958553fa))
- Updated hot reload to the new `HmrModuleHandler` options in `@seedcord/core`. ([#438](https://github.com/seedcord/seedcord/pull/438))
- Fixed the `type-fest` types in the published declarations failing to resolve, since each package listed `type-fest` only as a dev dependency. ([`50db882`](https://github.com/seedcord/seedcord/commit/50db8827aca008f874bf60e5796a696c894056cc))

#### 📦 Seedcord packages

- `@seedcord/errors` 0.15.0-next.3 → 0.15.0
- `@seedcord/utils` 0.9.1-next.1 → 0.9.1
- `@seedcord/logger` 0.6.0-next.1 → 0.6.0
- `@seedcord/types` 0.16.0-next.1 → 0.16.0

## 0.6.0

### 💥 Breaking

- Requires Node 24.22.1+ on 24.x or Node 26.12.1+ for the October 2026 security fixes. ([`cc7930b`](https://github.com/seedcord/seedcord/commit/cc7930b810b17be66cff49c6cd793b199ef752a3))
- A relative folder path in the bot config, a plugin's `dir`, Kysely's migrations folder, and a folder passed to `importFiles` now resolve against `root` from `seedcord.config.ts`. With `root: './src'`, write `interactions: { path: './handlers' }` where you wrote `'./src/handlers'`. Outside `seedcord dev` and the built output, like in a test or a `tsx` run, a relative path now throws `CoreDirectoryRootUnknown` while an absolute path like `resolve(import.meta.dirname, './handlers')` works as before. ([#382](https://github.com/seedcord/seedcord/pull/382))
- seedcord now needs envapt ≥9.2. Run `pnpm add envapt@latest`, then update your own envapt reads with the [v8 to v9 migration guide](https://envapt.materwelon.dev/docs/migration-v8-to-v9/). ([`99e7d64`](https://github.com/seedcord/seedcord/commit/99e7d6400b19af6db55548fd02c41ac1eb9b1737))
- A mistake in your own code or command line now throws `SeedcordTypeError`, like two handlers on one route or a bad CLI flag. A zero `Cooldown` and other numbers out of range get `SeedcordRangeError`. An env var with a bad value is reported as a plain `SeedcordError`. ([#397](https://github.com/seedcord/seedcord/pull/397))
- Error codes that cover the same failure are now merged, like the five match-arm codes into `MatchArmMissing`, and the codes of removed features, like `CliBootstrapWriteFailed`, are gone. Many of the rest have a new number, and some old numbers now belong to a different code. Match on the `SeedcordErrorCode` member and never on the raw number. ([#397](https://github.com/seedcord/seedcord/pull/397))
- `importFiles`, and with it every handler, command, subscriber, service and migration folder, now loads `.tsx`, `.mts`, `.jsx` and `.mjs` files as well as `.ts` and `.js`. A stray `.mjs` file left in a handler folder starts loading too. `seedcord build` writes each one as a `.js` file and throws `CoreDuplicateName` for two files that would build to the same one, like `Roll.ts` and `Roll.tsx`. ([#410](https://github.com/seedcord/seedcord/pull/410))
- `importFiles` now skips dotfiles, dot-folders, `node_modules`, `outDir` and the logs folder, the same way a built bot does. That covers handler, command and service folders, the command scan in `seedcord codegen` and `commands`, and hot reload in `seedcord dev`. Move a handler out of a folder like `.drafts/` to keep it loading. ([#359](https://github.com/seedcord/seedcord/pull/359))

### 🩹 Patch

- Handler, middleware, command, subscriber, and service folders now load their files sorted by path. ([#358](https://github.com/seedcord/seedcord/pull/358))
- `attach` now throws `CorePluginScopeMismatch` when a plugin's transport or runtime differs from the bot's, even when a cast or plain JS gets past the types. A plugin that narrows either one, like `Plugin<{ runtime: 'server' }>`, now has to pass the same value to `super()`, for example `super(host, { runtime: 'server' })`. ([#363](https://github.com/seedcord/seedcord/pull/363))
- Fixed a failed disconnect showing up twice at shutdown. The plugin used to log it and then throw it, and now only the thrown `PluginDisconnectFailed` reports it. ([#397](https://github.com/seedcord/seedcord/pull/397))

#### 📦 Seedcord packages

- `@seedcord/errors` 0.14.0-next.0 → 0.14.0
- `@seedcord/logger` 0.5.0-next.1 → 0.5.0
- `@seedcord/types` 0.15.0-next.0 → 0.15.0
- `@seedcord/utils` 0.9.0-next.1 → 0.9.0

## 0.5.4

### 🩹 Patch

- Every package declares Bun 1.4.2 as its minimum in `engines`. ([`edbe71a`](https://github.com/seedcord/seedcord/commit/edbe71a8c8d5c9f20a2166f8848d2a638798c196))

#### 📦 Seedcord packages

- `@seedcord/errors` 0.12.0 → 0.13.0
- `@seedcord/logger` 0.4.3 → 0.4.4
- `@seedcord/types` 0.14.3 → 0.14.4
- `@seedcord/utils` 0.8.16 → 0.8.17

## 0.5.3

### 🩹 Patch

- The README and the `discord-component-embed` doc comment examples now link the guide at `seedcord.org/guide` and the reference at `seedcord.org/docs`. ([#343](https://github.com/seedcord/seedcord/pull/343))
- Fixed the peer conflict that a bot on TypeScript 5.9 hit at install. The `typescript` peer now accepts 5.9, 6, and 7. ([#340](https://github.com/seedcord/seedcord/pull/340))

#### 📦 Seedcord packages

- `@seedcord/errors` 0.11.1 → 0.12.0
- `@seedcord/logger` 0.4.2 → 0.4.3
- `@seedcord/types` 0.14.1 → 0.14.2
- `@seedcord/utils` 0.8.15 → 0.8.16

## 0.5.2

### 🩹 Patch

- The README tagline now reads "The whole Discord bot, typed end to end". ([`56f9eb8`](https://github.com/seedcord/seedcord/commit/56f9eb8d40c0c654530f950480820ae863441935))

#### 📦 Seedcord packages

- `@seedcord/errors` 0.11.0 → 0.11.1
- `@seedcord/logger` 0.4.1 → 0.4.2
- `@seedcord/types` 0.14.0 → 0.14.1
- `@seedcord/utils` 0.8.14 → 0.8.15

## 0.5.1

### 🩹 Patch

#### 📦 Seedcord packages

- `@seedcord/errors` 0.10.0 → 0.11.0
- `@seedcord/utils` 0.8.13 → 0.8.14
- `@seedcord/logger` 0.4.0 → 0.4.1

## 0.5.0

### 💥 Breaking

- seedcord now needs envapt 8.2.2 or newer. Older versions throw `Cannot redefine property` when the CLI loads a class that reads its config through an `@Envapt` property. ([#327](https://github.com/seedcord/seedcord/pull/327))

### 🩹 Patch

#### 📦 Seedcord packages

- `@seedcord/logger` 0.3.3 → 0.4.0
- `@seedcord/errors` 0.9.0 → 0.10.0
- `@seedcord/utils` 0.8.12 → 0.8.13

## 0.4.3

### 🩹 Patch

#### 📦 Seedcord packages

- `@seedcord/errors` 0.8.0 → 0.9.0
- `@seedcord/types` 0.13.0 → 0.14.0
- `@seedcord/utils` 0.8.11 → 0.8.12
- `@seedcord/logger` 0.3.2 → 0.3.3

## 0.4.2

### 🩹 Patch

#### 📦 Seedcord packages

- `@seedcord/types` 0.12.0 → 0.13.0
- `@seedcord/errors` 0.7.0 → 0.8.0
- `@seedcord/logger` 0.3.1 → 0.3.2
- `@seedcord/utils` 0.8.10 → 0.8.11

## 0.4.1

### 🩹 Patch

#### 📦 Seedcord packages

- `@seedcord/errors` 0.6.0 → 0.7.0
- `@seedcord/types` 0.11.0 → 0.12.0
- `@seedcord/logger` 0.3.0 → 0.3.1
- `@seedcord/utils` 0.8.9 → 0.8.10

## 0.4.0

### 💥 Breaking

- Every shared symbol key now reads `seedcord:` plus kebab-case. Plugin service metadata moved to the same global registry the core keys use. Make sure to update your packages together! You don't need to change any code for this. ([#301](https://github.com/seedcord/seedcord/pull/301))

### 🩹 Patch

#### 📦 Seedcord packages

- `@seedcord/errors` 0.5.1 → 0.6.0
- `@seedcord/types` 0.10.1 → 0.11.0
- `@seedcord/logger` 0.2.2 → 0.3.0
- `@seedcord/utils` 0.8.8 → 0.8.9

## 0.3.0

### 💥 Breaking

- an error that reports a bad argument now throws `SeedcordTypeError` or `SeedcordRangeError`. Update any `isSeedcordError(error, 'SeedcordError', code)` call naming one of those codes, since branching on the code alone is unaffected. ([`1bf7d89`](https://github.com/seedcord/seedcord/commit/1bf7d89))

    An invalid plugin lifecycle timeout throws the new `PluginInvalidLifecycleTimeout` code.

### 🩹 Patch

#### 📦 Seedcord packages

- `@seedcord/errors` 0.4.3 → 0.5.0
- `@seedcord/logger` 0.2.1 → 0.2.2
- `@seedcord/types` 0.9.1 → 0.10.0
- `@seedcord/utils` 0.8.7 → 0.8.8

## 0.2.1

### 🩹 Patch

- Updated TSDoc reference generation. ([`1d2f1e3`](https://github.com/seedcord/seedcord/commit/1d2f1e3))

#### 📦 Seedcord packages

- `@seedcord/errors` 0.4.0 → 0.4.1
- `@seedcord/logger` 0.2.0 → 0.2.1
- `@seedcord/utils` 0.8.5 → 0.8.6
- `@seedcord/types` 0.9.0 → 0.9.1

## 0.2.0

### 🩹 Patch

- Update log colors in some places. ([`97b62ef`](https://github.com/seedcord/seedcord/commit/97b62ef))
- These packages now ship ESM only. `eslint-plugin-discordjs` keeps its CommonJS build. ([`f39cde0`](https://github.com/seedcord/seedcord/commit/f39cde0))
- Use `#` instead of `@` for tsconfig path aliases. ([`a259cdc`](https://github.com/seedcord/seedcord/commit/a259cdc))
- Rewrote package descriptions for all packages. Also added keywords. ([`a8d7b5f`](https://github.com/seedcord/seedcord/commit/a8d7b5f))
- Every package now declares Apache-2.0 along with its homepage, issue tracker, author, and funding link. ([`660a94d`](https://github.com/seedcord/seedcord/commit/660a94d))
- Every package now has a README describing that package, with badges and an install line. Seven of them previously shipped a copy of the root README that named no package at all. ([`c50ad6c`](https://github.com/seedcord/seedcord/commit/c50ad6c))

#### 📦 Seedcord packages

- `@seedcord/errors` 0.3.4 → 0.4.0
- `@seedcord/logger` 0.1.4 → 0.2.0
- `@seedcord/types` 0.8.2 → 0.9.0
- `@seedcord/utils` 0.8.4 → 0.8.5

## 0.1.4

### 💥 Breaking

- envapt is a peer dependency now. Your project and seedcord load one copy, so the framework reads the config you set through `Envapter`. ([`71a0b99`](https://github.com/seedcord/seedcord/commit/71a0b99))

### 🩹 Patch

#### 📦 Seedcord packages

- `@seedcord/logger` 0.1.3 → 0.1.4
- `@seedcord/errors` 0.3.3 → 0.3.4
- `@seedcord/types` 0.8.1 → 0.8.2
- `@seedcord/utils` 0.8.3 → 0.8.4

## 0.1.3

### 🩹 Patch

- 'reflect-metadata' is a direct dep now. No need to import it at the top. The packages import it in their index files, first thing. ([#237](https://github.com/seedcord/seedcord/pull/237))

#### 📦 Seedcord packages

- `@seedcord/errors` 0.3.2 → 0.3.3
- `@seedcord/logger` 0.1.2 → 0.1.3
- `@seedcord/utils` 0.8.2 → 0.8.3

## 0.1.2

### 🩹 Patch

- Update comments ([`272b729`](https://github.com/seedcord/seedcord/commit/272b729))

#### 📦 Seedcord packages

- `@seedcord/errors` 0.3.1 → 0.3.2
- `@seedcord/logger` 0.1.1 → 0.1.2
- `@seedcord/types` 0.8.1 → 0.8.2
- `@seedcord/utils` 0.8.1 → 0.8.2

## 0.1.1

### 🩹 Patch

- Bump deps. ([#228](https://github.com/seedcord/seedcord/pull/228))
- Set all packages' node floor to LTS. ([#228](https://github.com/seedcord/seedcord/pull/228))
- A hot reload now logs one line worded by what changed, `Unloaded` on a delete, `Registered` on a new file, and `Reloaded` with a duration on an edit. ([#231](https://github.com/seedcord/seedcord/pull/231))
- Now uses the appropriate log levels for logs across the lifecycle of the transports and plugins. ([#233](https://github.com/seedcord/seedcord/pull/233))

#### 📦 Seedcord packages

- `@seedcord/errors` 0.3.0 → 0.3.1
- `@seedcord/logger` 0.1.0 → 0.1.1
- `@seedcord/types` 0.8.0 → 0.8.1
- `@seedcord/utils` 0.8.0 → 0.8.1

## 0.1.0

### ✨ Minor

- New `@seedcord/plugin-mongoose`, replacing the mongoose surface from `@seedcord/plugins`. It attaches to a gateway bot and to an http server bot. ([#211](https://github.com/seedcord/seedcord/pull/211))

    Declare a model's schema as a `public static schema` member. Model cleanup covers only the models this plugin registered.

### 🩹 Patch

#### 📦 Seedcord packages

- `@seedcord/logger` 0.1.0 (new)
- `@seedcord/types` 0.7.2-next.0 → 0.8.0
- `@seedcord/utils` 0.7.1-next.0 → 0.8.0
- `@seedcord/errors` 0.2.2-next.0 → 0.3.0
