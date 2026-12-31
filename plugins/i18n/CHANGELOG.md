# @seedcord/plugin-i18n

## 0.2.0

### 💥 Breaking

- The i18n plugin now stops your bot at startup when `path` doesn't have the `.ftl` file for `base`. If you only translate commands, add that file and leave it empty. ([#509](https://github.com/seedcord/seedcord/pull/509), thanks [@camdzic](https://github.com/camdzic))

### ✨ Minor

- Added `i18n.localizations()` to format a message in every locale that has a `.ftl` file. You can pass the result to any Discord field that takes a `LocalizationMap`. ([#509](https://github.com/seedcord/seedcord/pull/509), thanks [@camdzic](https://github.com/camdzic))

### 🩹 Patch

- Updated the package keywords on npm. ([`af34bb5`](https://github.com/seedcord/seedcord/commit/af34bb538358e74637130f47cabf629515fdfc54))

#### 📦 Seedcord packages

- `@seedcord/errors` 1.0.0-rc.1 → 1.0.0
- `@seedcord/utils` 1.0.0-rc.1 → 1.0.0

## 0.1.3-rc.0

### 🩹 Patch

#### 📦 Seedcord packages

- `@seedcord/errors` 0.25.1 → 1.0.0-rc.0
- `@seedcord/core` 0.25.1 → 1.0.0-rc.0
- `@seedcord/utils` 0.25.1 → 1.0.0-rc.0

## 0.1.2

### 🩹 Patch

- Updated the license year to 2027 and added credits to the README. ([`4a1637a`](https://github.com/seedcord/seedcord/commit/4a1637a132fa7559cb0582437af284e60dfabf7b))

#### 📦 Seedcord packages

- `@seedcord/errors` 0.16.1 → 0.17.0
- `@seedcord/utils` 0.10.0 → 0.10.1
- `@seedcord/core` 0.14.1 → 0.15.0

## 0.1.1

### 🩹 Patch

#### 📦 Seedcord packages

- `@seedcord/core` 0.14.0 → 0.14.1

## 0.1.0

### ✨ Minor

- Added `@seedcord/plugin-i18n`, which gives every handler a `t` function that formats your Fluent messages in the user's Discord language. `seedcord codegen` types each message's key and variables. With a `commandTranslations` file per locale, the plugin also translates your commands before each deploy. ([#464](https://github.com/seedcord/seedcord/pull/464))

### 🩹 Patch

#### 📦 Seedcord packages

- `@seedcord/errors` 0.16.0-next.1 → 0.16.0
- `@seedcord/utils` 0.10.0-next.1 → 0.10.0
