# @seedcord/plugin-tasks

## 0.3.0

### 💥 Breaking

- Fixed a bug where cron jobs lost their state when a bot with a `kv` driver restarted. A task you paused is now still paused after a restart, and a task with `maxRuns: 1` no longer runs again each time the bot starts. Call the new `reset()` if you want that task to run again. ([#507](https://github.com/seedcord/seedcord/pull/507), thanks [@camdzic](https://github.com/camdzic))

### ✨ Minor

- Added `reset()` to the tasks plugin, which clears a cron job's run count and your last `pause()` or `resume()`. ([#507](https://github.com/seedcord/seedcord/pull/507), thanks [@camdzic](https://github.com/camdzic))
- Each task's `execute()` now runs inside every attached plugin's `aroundWork` hook, so a tracing plugin can wrap a task run. ([#502](https://github.com/seedcord/seedcord/pull/502))

### 🩹 Patch

- Updated the package keywords on npm. ([`af34bb5`](https://github.com/seedcord/seedcord/commit/af34bb538358e74637130f47cabf629515fdfc54))

#### 📦 Seedcord packages

- `@seedcord/errors` 0.25.1 → 1.0.0
- `@seedcord/utils` 0.25.1 → 1.0.0
- `@seedcord/logger` 0.25.1 → 1.0.0
- `@seedcord/core` 0.25.1 → 1.0.0
- `@seedcord/gateway` 0.25.1 → 1.0.0
- `@seedcord/http` 0.25.1 → 1.0.0

## 0.2.1

### 🩹 Patch

- Fixed the bot's logger setup not applying to task log lines under Yarn's pnpm linker. The plugin now peers on `envapt`, so Yarn gives it the bot's copy of `@seedcord/logger`. ([#499](https://github.com/seedcord/seedcord/pull/499))

#### 📦 Seedcord packages

- `@seedcord/errors` 0.17.0 → 0.17.1

## 0.2.0

### ✨ Minor

- Other plugins can now add tasks or services for this plugin to load by listing them in their new `contributes` field. `Task`, `KyselyService`, and `MongooseService` now have a public `core` so those classes can call `Plugin.of(this)`. ([#484](https://github.com/seedcord/seedcord/pull/484))

### 🩹 Patch

- Updated the license year to 2027 and added credits to the README. ([`4a1637a`](https://github.com/seedcord/seedcord/commit/4a1637a132fa7559cb0582437af284e60dfabf7b))

#### 📦 Seedcord packages

- `@seedcord/logger` 0.8.0-next.0 → 0.8.0
- `@seedcord/errors` 0.17.0-next.0 → 0.17.0
- `@seedcord/utils` 0.10.1-next.1 → 0.10.1

## 0.1.2-next.1

### 🩹 Patch

- `init()` is now marked `override` as `init()` is optional on `Plugin` in `@seedcord/core`. ([`b38e7c5`](https://github.com/seedcord/seedcord/commit/b38e7c549022e684a636757ee89538f2318e55e2))

## 0.1.2-next.0

### 🩹 Patch

#### 📦 Seedcord packages

- `@seedcord/logger` 0.7.0 → 0.8.0-next.0
- `@seedcord/errors` 0.16.1 → 0.17.0-next.0
- `@seedcord/utils` 0.10.0 → 0.10.1-next.0
- `@seedcord/core` 0.14.1 → 0.15.0-next.0
- `@seedcord/gateway` 0.11.1 → 0.12.0-next.0
- `@seedcord/http` 0.14.1 → 0.15.0-next.0

## 0.1.1

### 🩹 Patch

#### 📦 Seedcord packages

- `@seedcord/core` 0.14.0 → 0.14.1
- `@seedcord/gateway` 0.11.0 → 0.11.1
- `@seedcord/http` 0.14.0 → 0.14.1

## 0.1.0

### ✨ Minor

- Added `@seedcord/plugin-tasks`, which runs the `Task` classes in a folder on a cron pattern, or once later through `tasks.schedule()`. Scheduled tasks are stored in `config.kv`, so they're still there after a restart if your driver keeps its records. Cron jobs and scheduled jobs don't run on their own under `seedcord dev` unless you pass `runInDev: true` to the plugin. ([#434](https://github.com/seedcord/seedcord/pull/434), thanks [@camdzic](https://github.com/camdzic))

### 🩹 Patch

#### 📦 Seedcord packages

- `@seedcord/errors` 0.16.0-next.1 → 0.16.0
- `@seedcord/utils` 0.10.0-next.1 → 0.10.0
- `@seedcord/logger` 0.7.0-next.1 → 0.7.0
