# @seedcord/plugin-oauth

## 0.3.1

### 🩹 Patch

- Updated the package keywords on npm. ([`af34bb5`](https://github.com/seedcord/seedcord/commit/af34bb538358e74637130f47cabf629515fdfc54))
- Fixed the `revoke()` docs to match Discord, which revokes every token of one authorization. They used to claim it ended all of a user's grants to your app. ([`e6e7516`](https://github.com/seedcord/seedcord/commit/e6e7516505f3207540201591a6ce31afbd1678dd))

#### 📦 Seedcord packages

- `@seedcord/errors` 0.25.1 → 1.0.0
- `@seedcord/utils` 0.25.1 → 1.0.0
- `@seedcord/types` 0.25.1 → 1.0.0
- `@seedcord/core` 0.25.1 → 1.0.0

## 0.3.0

### ✨ Minor

- Fixed a bug where one copy of your bot could refresh a user's tokens and save them again after `forget()` in another copy. The fix needs a `config.kv` driver that implements `KvVersionedDriver`, like `D1Driver`. ([#493](https://github.com/seedcord/seedcord/pull/493))

### 🩹 Patch

- Updated the license year to 2027 and added credits to the README. ([`4a1637a`](https://github.com/seedcord/seedcord/commit/4a1637a132fa7559cb0582437af284e60dfabf7b))
- Now needs `@seedcord/core` 0.15.0 or later. ([#491](https://github.com/seedcord/seedcord/pull/491))

#### 📦 Seedcord packages

- `@seedcord/types` 0.18.0-next.1 → 0.18.0
- `@seedcord/errors` 0.17.0-next.1 → 0.17.0
- `@seedcord/utils` 0.10.1-next.2 → 0.10.1

## 0.2.2-next.2

### 🩹 Patch

- Bump the license copyright year to 2027. Also add creds to READMEs ([`4a1637a`](https://github.com/seedcord/seedcord/commit/4a1637a132fa7559cb0582437af284e60dfabf7b))

#### 📦 Seedcord packages

- `@seedcord/errors` 0.17.0-next.0 → 0.17.0-next.1
- `@seedcord/types` 0.18.0-next.0 → 0.18.0-next.1
- `@seedcord/utils` 0.10.1-next.1 → 0.10.1-next.2

## 0.2.2-next.1

### 🩹 Patch

- `init()` is now marked `override` as `init()` is optional on `Plugin` in `@seedcord/core`. ([`b38e7c5`](https://github.com/seedcord/seedcord/commit/b38e7c549022e684a636757ee89538f2318e55e2))

## 0.2.2-next.0

### 🩹 Patch

#### 📦 Seedcord packages

- `@seedcord/types` 0.17.0 → 0.18.0-next.0
- `@seedcord/errors` 0.16.1 → 0.17.0-next.0
- `@seedcord/utils` 0.10.0 → 0.10.1-next.0
- `@seedcord/core` 0.14.1 → 0.15.0-next.0

## 0.2.1

### 🩹 Patch

#### 📦 Seedcord packages

- `@seedcord/core` 0.14.0 → 0.14.1

## 0.2.0

### ✨ Minor

- Added `isRedirectListed()` to `OAuthClient`. It tells you whether the client's `redirectUri` is under Redirects on your application's OAuth2 page. Discord refuses logins until it is. ([#477](https://github.com/seedcord/seedcord/pull/477))

### 🩹 Patch

#### 📦 Seedcord packages

- `@seedcord/errors` 0.16.0 → 0.16.1

## 0.1.0

### ✨ Minor

- Added `@seedcord/plugin-oauth`, which logs people in with Discord and calls the API as them, like `this.core.oauth.as(userId).guilds()`. It keeps each user's tokens encrypted in your bot's `kv` and refreshes them before they expire. ([#473](https://github.com/seedcord/seedcord/pull/473))

### 🩹 Patch

#### 📦 Seedcord packages

- `@seedcord/errors` 0.16.0-next.1 → 0.16.0
- `@seedcord/utils` 0.10.0-next.1 → 0.10.0
- `@seedcord/types` 0.17.0-next.1 → 0.17.0
