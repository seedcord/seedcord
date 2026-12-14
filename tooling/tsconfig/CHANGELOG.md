# @seedcord/tsconfig

## 3.0.2

### 🩹 Patch

- Updated the license year to 2027 and added credits to the README. ([`4a1637a`](https://github.com/seedcord/seedcord/commit/4a1637a132fa7559cb0582437af284e60dfabf7b))

## 3.0.1

### 🩹 Patch

- Fixed the base config's `exclude`, which pointed at the folder this package is installed in. It now skips `node_modules`, `dist`, `coverage` and `tests/temp` in your own project. ([`930c4a1`](https://github.com/seedcord/seedcord/commit/930c4a14c25dd82cdeea0b4b01b486b505c53a91))

## 3.0.0

### 💥 Major (breaking)

- Requires Node 24.22.1+ on 24.x or Node 26.12.1+ for the October 2026 security fixes. ([`cc7930b`](https://github.com/seedcord/seedcord/commit/cc7930b810b17be66cff49c6cd793b199ef752a3))

### 🩹 Patch

- Updated the README. ([`0a2520e`](https://github.com/seedcord/seedcord/commit/0a2520e3ac58ce714dae728c5b9fc6f60d40c7c2))

## 2.0.6

### 🩹 Patch

- Every package declares Bun 1.4.2 as its minimum in `engines`. ([`edbe71a`](https://github.com/seedcord/seedcord/commit/edbe71a8c8d5c9f20a2166f8848d2a638798c196))

## 2.0.5

### 🩹 Patch

- The README and the `discord-component-embed` doc comment examples now link the guide at `seedcord.org/guide` and the reference at `seedcord.org/docs`. ([#343](https://github.com/seedcord/seedcord/pull/343))

## 2.0.4

### 🩹 Patch

- The README tagline now reads "The whole Discord bot, typed end to end". ([`56f9eb8`](https://github.com/seedcord/seedcord/commit/56f9eb8d40c0c654530f950480820ae863441935))

## 2.0.3

### 🩹 Patch

- Rewrote package descriptions for all packages. Also added keywords. ([`a8d7b5f`](https://github.com/seedcord/seedcord/commit/a8d7b5f))
- Every package now declares Apache-2.0 along with its homepage, issue tracker, author, and funding link. ([`660a94d`](https://github.com/seedcord/seedcord/commit/660a94d))
- Every package now has a README describing that package, with badges and an install line. Seven of them previously shipped a copy of the root README that named no package at all. ([`c50ad6c`](https://github.com/seedcord/seedcord/commit/c50ad6c))

## 2.0.2

### 🩹 Patch

- Set all packages' node floor to LTS. ([#228](https://github.com/seedcord/seedcord/pull/228))

## 2.0.1

### 🩹 Patch

- update LICENSE copyright year ([#152](https://github.com/seedcord/seedcord/pull/152))

## 2.0.0

### 💥 Major (breaking)

- strip compiler options that became defaults or no-ops in ts 6.0. `esModuleInterop` is no longer set (was explicit `false` in `1.1.2`); consumers on ts 6.0+ now inherit the default of `true`. set `"esModuleInterop": false` in your own tsconfig if you depend on the older import semantics. also drops `allowSyntheticDefaultImports`, all 8 emit-related flags (no-op under `noEmit: true`), 3 redundant-default flags (`noPropertyAccessFromIndexSignature`, `allowArbitraryExtensions`, `allowImportingTsExtensions`), and the redundant `Decorators` + `Decorators.Legacy` lib entries (transitively included via `ESNext` per ts pr #63408). framework decorator code (`@Command`, `@RegisterEffect`, `@Envapt`) verified clean. ([`a34366b`](https://github.com/seedcord/seedcord/commit/a34366b))

## 1.1.2

### 🩹 Patch

- bump general dependencies ([`f8fbe70`](https://github.com/seedcord/seedcord/commit/f8fbe70))

## 1.1.1

### 🩹 Patch

- bump deps ([`1d8986b`](https://github.com/seedcord/seedcord/commit/1d8986b))

## 1.1.0

### ✨ Minor

- make package public ([#78](https://github.com/seedcord/seedcord/pull/78))

## 1.0.6

### 🩹 Patch

- custom seedcord errors and error codes ([#62](https://github.com/seedcord/seedcord/pull/62))

## 1.0.5

### 🩹 Patch

- set up project-wide ci/cd ([#47](https://github.com/seedcord/seedcord/pull/47))
- bump deps ([`31d1a56`](https://github.com/seedcord/seedcord/commit/31d1a56))

## 1.0.4

### 🩹 Patch

- bump deps

## 1.0.3

### 🩹 Patch

- bump deps ([`8a7591a`](https://github.com/seedcord/seedcord/commit/8a7591a))

## 1.0.2

### 🩹 Patch

- cleanup package files and bump deps ([`5ac7d83`](https://github.com/seedcord/seedcord/commit/5ac7d83))

## 1.0.1

### 🩹 Patch

- fix repository url in package.json ([#19](https://github.com/seedcord/seedcord/pull/19))
- add LICENSE to all package roots ([#19](https://github.com/seedcord/seedcord/pull/19))
