# @seedcord/plugin-linked-roles

## 0.3.0

### ✨ Minor

- `nameLocalizations` and `descriptionLocalizations` on a Linked Roles record can now be functions, so you can read the translations from your Fluent files with `i18n.localizations()`. The plugin calls them once while the bot starts. ([#509](https://github.com/seedcord/seedcord/pull/509), thanks [@camdzic](https://github.com/camdzic))

### 🩹 Patch

- Updated the package keywords on npm. ([`af34bb5`](https://github.com/seedcord/seedcord/commit/af34bb538358e74637130f47cabf629515fdfc54))

#### 📦 Seedcord packages

- `@seedcord/plugin-oauth` 0.3.1-rc.0 → 0.3.1
- `@seedcord/errors` 1.0.0-rc.1 → 1.0.0
- `@seedcord/utils` 1.0.0-rc.1 → 1.0.0

## 0.2.2-rc.0

### 🩹 Patch

#### 📦 Seedcord packages

- `@seedcord/errors` 0.25.1 → 1.0.0-rc.0
- `@seedcord/core` 0.25.1 → 1.0.0-rc.0
- `@seedcord/utils` 0.25.1 → 1.0.0-rc.0
- `@seedcord/plugin-oauth` 0.3.0 → 0.3.1-rc.0

## 0.2.1

### 🩹 Patch

- Updated the license year to 2027 and added credits to the README. ([`4a1637a`](https://github.com/seedcord/seedcord/commit/4a1637a132fa7559cb0582437af284e60dfabf7b))
- Now needs `@seedcord/core` 0.15.0 or later. ([#491](https://github.com/seedcord/seedcord/pull/491))

#### 📦 Seedcord packages

- `@seedcord/errors` 0.16.1 → 0.17.0
- `@seedcord/plugin-oauth` 0.2.1 → 0.3.0
- `@seedcord/utils` 0.10.0 → 0.10.1
- `@seedcord/core` 0.14.1 → 0.15.0

## 0.2.0

### ✨ Minor

- A `connected` result from `onResult` or `push()` now has a `connection` field with the values that the plugin sent to Discord, typed by your `records`. `ConnectionResult` and `LinkedRolesResult` now take your records as a type argument, like `LinkedRolesResult<typeof records>`. ([`f97a2e9`](https://github.com/seedcord/seedcord/commit/f97a2e9d05c3ad8d0e34f05509a363e74005609c))

### 🩹 Patch

#### 📦 Seedcord packages

- `@seedcord/core` 0.14.0 → 0.14.1
- `@seedcord/plugin-oauth` 0.2.0 → 0.2.1

## 0.1.0

### ✨ Minor

- Added `@seedcord/plugin-linked-roles`, which sets up Discord's Linked Roles for your bot and types the values you return, like `metadata: { matches_won }` for an integer record. ([#477](https://github.com/seedcord/seedcord/pull/477))

### 🩹 Patch

#### 📦 Seedcord packages

- `@seedcord/errors` 0.16.0 → 0.16.1
- `@seedcord/plugin-oauth` 0.1.0 → 0.2.0
