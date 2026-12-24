# @seedcord/event-emitter

## 1.0.0-rc.1

No changes in this release.

## 1.0.0-rc.0

### ✨ Minor

- `on()`, `once()`, and `off()` now take a listener that returns any value, so an async listener no longer needs an `eslint-disable` for `no-misused-promises`. ([#501](https://github.com/seedcord/seedcord/pull/501))
- Added `onListenerAdded`, which runs each time `on()` or `once()` adds a listener. `emitSafe()`, `onListenerRun`, and `onListenerError` now have docs, and the README shows how a subclass uses them with async listeners. ([#501](https://github.com/seedcord/seedcord/pull/501))

## 0.2.3

### 🩹 Patch

- Updated the license year to 2027 and added credits to the README. ([`4a1637a`](https://github.com/seedcord/seedcord/commit/4a1637a132fa7559cb0582437af284e60dfabf7b))

## 0.2.2

### 🩹 Patch

- Reworded error messages, CLI output, and TSDoc in plainer English. ([#449](https://github.com/seedcord/seedcord/pull/449))

## 0.2.1

### 🩹 Patch

- `@seedcord/core` now reads `onListenerRun` from here. ([#442](https://github.com/seedcord/seedcord/pull/442))

## 0.2.0

### 💥 Breaking

- Requires Node 24.22.1+ on 24.x or Node 26.12.1+ for the October 2026 security fixes. ([`cc7930b`](https://github.com/seedcord/seedcord/commit/cc7930b810b17be66cff49c6cd793b199ef752a3))

### 🩹 Patch

- Updated the README. ([`0a2520e`](https://github.com/seedcord/seedcord/commit/0a2520e3ac58ce714dae728c5b9fc6f60d40c7c2))

## 0.1.8

### 🩹 Patch

- Every package declares Bun 1.4.2 as its minimum in `engines`. ([`edbe71a`](https://github.com/seedcord/seedcord/commit/edbe71a8c8d5c9f20a2166f8848d2a638798c196))

## 0.1.7

### 🩹 Patch

- The README and the `discord-component-embed` doc comment examples now link the guide at `seedcord.org/guide` and the reference at `seedcord.org/docs`. ([#343](https://github.com/seedcord/seedcord/pull/343))
- Fixed the peer conflict that a bot on TypeScript 5.9 hit at install. The `typescript` peer now accepts 5.9, 6, and 7. ([#340](https://github.com/seedcord/seedcord/pull/340))

## 0.1.6

### 🩹 Patch

- The README tagline now reads "The whole Discord bot, typed end to end". ([`56f9eb8`](https://github.com/seedcord/seedcord/commit/56f9eb8d40c0c654530f950480820ae863441935))

## 0.1.5

### 🩹 Patch

- An async listener that throws used to crash the process. Its error now reaches `onListenerError`, the same as a synchronous one. This covers listeners registered with both `on()` and `once()`. ([#293](https://github.com/seedcord/seedcord/pull/293))

## 0.1.4

### 🩹 Patch

- Updated TSDoc reference generation. ([`1d2f1e3`](https://github.com/seedcord/seedcord/commit/1d2f1e3))

## 0.1.3

### 🩹 Patch

- These packages now ship ESM only. `eslint-plugin-discordjs` keeps its CommonJS build. ([`f39cde0`](https://github.com/seedcord/seedcord/commit/f39cde0))
- Use `#` instead of `@` for tsconfig path aliases. ([`a259cdc`](https://github.com/seedcord/seedcord/commit/a259cdc))
- Rewrote package descriptions for all packages. Also added keywords. ([`a8d7b5f`](https://github.com/seedcord/seedcord/commit/a8d7b5f))
- Every package now declares Apache-2.0 along with its homepage, issue tracker, author, and funding link. ([`660a94d`](https://github.com/seedcord/seedcord/commit/660a94d))
- Every package now has a README describing that package, with badges and an install line. Seven of them previously shipped a copy of the root README that named no package at all. ([`c50ad6c`](https://github.com/seedcord/seedcord/commit/c50ad6c))

## 0.1.2

### 🩹 Patch

- Update comments ([`272b729`](https://github.com/seedcord/seedcord/commit/272b729))

## 0.1.1

### 🩹 Patch

- Set all packages' node floor to LTS. ([#228](https://github.com/seedcord/seedcord/pull/228))

## 0.1.0

### 💥 Breaking

- Node 24.3 or newer is required. ([`789f17a`](https://github.com/seedcord/seedcord/commit/789f17a))

### ✨ Minor

- New `@seedcord/event-emitter`, a pure-JS `TypedEventEmitter` with typed per-event tuples and no `node:events` dependency. ([`789f17a`](https://github.com/seedcord/seedcord/commit/789f17a))

    `waitFor(event, { filter, signal, timeoutMs })` resolves on the first matching payload and rejects with a `WaitForError`. A listener's `this` is unbound, so use an arrow or a bound method.
