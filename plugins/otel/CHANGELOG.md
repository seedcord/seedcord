# @seedcord/plugin-otel

## 0.1.0

### ✨ Minor

- Added support for `OTEL_SDK_DISABLED=true`, which turns the plugin off, for example in tests. ([#518](https://github.com/seedcord/seedcord/pull/518))
- Added `@seedcord/plugin-otel`, which sends a bot's traces, metrics, and logs to an OpenTelemetry backend over OTLP/HTTP. It works with gateway bots and with http bots on a server or on Workers. ([#494](https://github.com/seedcord/seedcord/pull/494), thanks [@KTrain5169](https://github.com/KTrain5169))

### 🩹 Patch

- Fixed a loop that filled the log when no logs endpoint was set. The plugin doesn't print log records to the console anymore. ([#518](https://github.com/seedcord/seedcord/pull/518))
- Updated the package keywords on npm. ([`af34bb5`](https://github.com/seedcord/seedcord/commit/af34bb538358e74637130f47cabf629515fdfc54))

#### 📦 Seedcord packages

- `@seedcord/errors` 0.25.1 → 1.0.0
- `@seedcord/utils` 0.25.1 → 1.0.0
- `@seedcord/types` 0.25.1 → 1.0.0
- `@seedcord/core` 0.25.1 → 1.0.0
