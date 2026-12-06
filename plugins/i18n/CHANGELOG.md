# @seedcord/plugin-i18n

## 0.1.2-next.2

### 🩹 Patch

- Bump the license copyright year to 2027. Also add creds to READMEs ([`4a1637a`](https://github.com/seedcord/seedcord/commit/4a1637a132fa7559cb0582437af284e60dfabf7b))

#### 📦 Seedcord packages

- `@seedcord/errors` 0.17.0-next.0 → 0.17.0-next.1
- `@seedcord/utils` 0.10.1-next.1 → 0.10.1-next.2

## 0.1.2-next.1

### 🩹 Patch

- `init()` is now marked `override` as `init()` is optional on `Plugin` in `@seedcord/core`. ([`b38e7c5`](https://github.com/seedcord/seedcord/commit/b38e7c549022e684a636757ee89538f2318e55e2))

## 0.1.2-next.0

### 🩹 Patch

#### 📦 Seedcord packages

- `@seedcord/errors` 0.16.1 → 0.17.0-next.0
- `@seedcord/utils` 0.10.0 → 0.10.1-next.0
- `@seedcord/core` 0.14.1 → 0.15.0-next.0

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
