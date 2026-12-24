# discord-component-embed

## 1.2.0-rc.0

### ✨ Minor

- Added `<Collapsible>` (with `<CollapsibleItem>`) and `<OverflowMenu>` (with `<OverflowMenuGroup>` & `<LinkMenuItem>`), and a `size` on `<Thumbnail>`. ([#512](https://github.com/seedcord/seedcord/pull/512))

### 🩹 Patch

- Fixed `<LinkButton>` accepting a `discord://` url. Discord shows the Open Graph card for an embed with one, so `toComponentEmbed` now throws on it, the same as for any url that isn't `http` or `https`. ([#512](https://github.com/seedcord/seedcord/pull/512))

## 1.1.2

### 🩹 Patch

- Updated the license year to 2027 and added credits to the README. ([`4a1637a`](https://github.com/seedcord/seedcord/commit/4a1637a132fa7559cb0582437af284e60dfabf7b))

## 1.1.1

### 🩹 Patch

- Reworded error messages, CLI output, and TSDoc in plainer English. ([#449](https://github.com/seedcord/seedcord/pull/449))

## 1.1.0

### 💥 Breaking

- Requires Node 24.22.1+ on 24.x or Node 26.12.1+ for the October 2026 security fixes. ([`cc7930b`](https://github.com/seedcord/seedcord/commit/cc7930b810b17be66cff49c6cd793b199ef752a3))

### 🩹 Patch

- Updated the README. ([`0a2520e`](https://github.com/seedcord/seedcord/commit/0a2520e3ac58ce714dae728c5b9fc6f60d40c7c2))

## 1.0.0

### 🎉 Stable

- `discord-component-embed` is now stable at 1.0.0, and its checks match the rules in Discord's published link preview docs. Nothing in the API changed since 0.5.1. ([#360](https://github.com/seedcord/seedcord/pull/360))

## 0.5.2-next.0

### 🩹 Patch

- Updated the README. ([`0a2520e`](https://github.com/seedcord/seedcord/commit/0a2520e3ac58ce714dae728c5b9fc6f60d40c7c2))

## 0.5.1

### 🩹 Patch

- Every package declares Bun 1.4.2 as its minimum in `engines`. ([`edbe71a`](https://github.com/seedcord/seedcord/commit/edbe71a8c8d5c9f20a2166f8848d2a638798c196))

## 0.5.0

### ✨ Minor

- The script tag and the docs now use `type="application/vnd.discord.component-embed+json"`, Discord's own type for a component embed. `check` accepts it on a `<script>` or `<link>`, and still accepts `application/json`. ([#338](https://github.com/seedcord/seedcord/pull/338))

### 🩹 Patch

- `fromPayload` and `check` accept an `id` on a link button, which Discord now allows. It follows the same rules as every other `id`. ([#338](https://github.com/seedcord/seedcord/pull/338))
- Fixed `check` failing a page whose `<link>` points at an `http://` URL. Discord fetches that JSON over http and shows the card. ([#338](https://github.com/seedcord/seedcord/pull/338))
- Fixed `check` passing a page that Discord shows no preview for. Discord reads a page only when it's served as `text/html` or `application/xhtml+xml`. ([#338](https://github.com/seedcord/seedcord/pull/338))
- `fromPayload` and `check` now reject any key in `media` other than `url`, like `width` or `proxy_url`. Discord shows the Open Graph card for those. ([#338](https://github.com/seedcord/seedcord/pull/338))
- The README and `ComponentEmbedError` docs now say that Discord shows no preview at all for most payloads that break its general component rules, like a bad `id`. They used to say Discord shows the Open Graph card for every invalid payload. ([#338](https://github.com/seedcord/seedcord/pull/338))
- The README and the `discord-component-embed` doc comment examples now link the guide at `seedcord.org/guide` and the reference at `seedcord.org/docs`. ([#343](https://github.com/seedcord/seedcord/pull/343))

## 0.4.1

### 🩹 Patch

- The `Thumbnail` example TSDoc now shows the tagline "The whole Discord bot, typed end to end". ([`56f9eb8`](https://github.com/seedcord/seedcord/commit/56f9eb8d40c0c654530f950480820ae863441935))

## 0.4.0

### ✨ Minor

- Added a `discord-component-embed check` command that runs the checks on a JSON file, an HTML file from your build, or a live page. For a page, it fetches the HTML with Discord's crawler user agent and measures the JSON as the page sends it. ([#332](https://github.com/seedcord/seedcord/pull/332))
- Added `fromPayload` to check component embed JSON you already have, like a file you wrote by hand. It turns the JSON into a tree, and `toComponentEmbed` checks that tree against every rule a JSX card goes through. ([#332](https://github.com/seedcord/seedcord/pull/332))

## 0.3.0

### 💥 Breaking

- Fixed an inline script over 3000 bytes passing every check while Discord fell back to the Open Graph card. `toComponentEmbed` and everything built on it now throw `OverLimit` when the JSON is over 3000 bytes, the same way `componentEmbedResponse` already did. ([#331](https://github.com/seedcord/seedcord/pull/331))
- Fixed a card with galleries holding 11 or more media items between them, like 10 + 1, passing every check while Discord fell back to the Open Graph card. `toComponentEmbed` and everything built on it now throw `OverLimit` past 10 items across all galleries. ([#331](https://github.com/seedcord/seedcord/pull/331))
- `TextChild` is no longer exported. Write `TextDisplayProps['children']` where you typed text with it. ([#331](https://github.com/seedcord/seedcord/pull/331))

### ✨ Minor

- `ComponentEmbedError` has a new `path` field with the steps from the root to the component that broke a rule, like `['Container', 'PostCard', 'Section 2']`. The message ends with the same steps after `Found at`. ([#331](https://github.com/seedcord/seedcord/pull/331))

### 🩹 Patch

- Error messages now show what broke a rule and how to fix it, like the start of a label that runs too long or where a `<Thumbnail>` placed straight in a `<Container>` should go. ([#331](https://github.com/seedcord/seedcord/pull/331))
- Fixed `toComponentEmbedJson`, `toComponentEmbedScript`, and `<ComponentEmbed>` spending six of Discord's 3000 bytes on every `<`, like the ones in custom emoji and mentions, by escaping only `</` and `<!--`. ([#331](https://github.com/seedcord/seedcord/pull/331))
- Installing the package no longer pulls in `discord-api-types`, because the Discord types it uses now ship inside its own type declarations. ([#331](https://github.com/seedcord/seedcord/pull/331))

## 0.2.2

### 🩹 Patch

- Improved the TSDoc across the package to say what each symbol is and what you do with it. ([`0c7e467`](https://github.com/seedcord/seedcord/commit/0c7e4674cd7dfd8a6b6e55f7c3b412147b2fd291))

## 0.2.1

### 🩹 Patch

- Shrank the README image from 1.2 MB to 54 KB and added `link-previews` and `discord-link-preview` to the keywords.

## 0.2.0

### 💥 Breaking

- If your own component passes its `children` into one of these components, type that prop as `EmbedNode`. `ReactNode` and Preact's `ComponentChildren` no longer fit. ([#321](https://github.com/seedcord/seedcord/pull/321))
- `<ComponentEmbed>` moved to `discord-component-embed/react`. ([#321](https://github.com/seedcord/seedcord/pull/321))

### ✨ Minor

- Added `toComponentEmbedJson`. It returns the card's JSON with every `<` escaped, for a framework that writes the `<script>` tag itself. ([#321](https://github.com/seedcord/seedcord/pull/321))
- React is an optional peer now. Only `discord-component-embed/react` needs it, from React 17 up. ([#321](https://github.com/seedcord/seedcord/pull/321))
- Added support for trees built with Preact JSX or `preact/compat`. ([#321](https://github.com/seedcord/seedcord/pull/321))
- Added `h()` and a JSX runtime for `jsxImportSource: 'discord-component-embed'`. Both build the tree without React. ([#321](https://github.com/seedcord/seedcord/pull/321))

## 0.1.0

### ✨ Minor

- New package that builds a Discord component embed link preview from JSX and throws when the tree breaks a rule of the format. ([#319](https://github.com/seedcord/seedcord/pull/319))
