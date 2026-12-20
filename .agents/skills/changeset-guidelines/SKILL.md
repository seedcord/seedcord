---
name: changeset-guidelines
description: Use this when writing or reviewing a changeset in `.changeset/*.md`. Covers how behavior sets the release type, the opening verb for each kind of entry, how much of a mechanism one sentence should carry, and how to scope a migration step. It's drawn from a real review where one changeset needed ten corrections before it shipped.
---

# Changesets

A changeset becomes a changelog entry, which someone scans while deciding whether an upgrade breaks their bot. Get the release type right first, then say what changed once, in the reader's own case.

This skill covers what to put in a changeset. `writing-voice` covers how any sentence in this repo sounds. `release-version` covers cutting the release itself.

The shape is fixed, and `vp run lint:changesets` rejects anything else:

- One paragraph on one line. No second paragraph, list, heading, quote, or code block.
- At most two sentences for a patch and three otherwise. One sentence is fine when it already states the reader's own case. A second sentence states that case when the first one cannot.
- `**BREAKING:**` plus a space opens the summary when the change breaks. The changeset never bumps a package as a patch, and a `major` bump is only for a package already past 1.0. A `0.x` package reaches `1.0.0` with a `major` bump whose summary mentions `1.0.0`.

---

## 1. The release type follows behavior

Ask whether a running bot behaves differently after the upgrade. Never ask whether the types still compile. Pre-1.0 in this repo, a yes answer means a `minor` bump carrying the bold `**BREAKING:**` prefix.

A durable store keyed on the old behavior changes silently. In the worked example below, every persisted cooldown window reset on upgrade, and nothing in the build said so.

---

## 2. Open with what kind of entry this is

Open with the past-tense verb for the kind of change: `Added` for a new API, `Renamed` or `Removed` for a surface that moved or went away, `Fixed` for a bug fix. A breaking entry puts the verb right after `**BREAKING:**`. A second change gets its own changeset.

```txt
BAD: "The `'button'` key of `RowComponent` is now `'actions'`"
GOOD: "Renamed `'button'` to `'actions'` in `RowComponent`"
```

Why: a changelog gets scanned, so the first word has to say what kind of entry this is. Each changeset becomes one changelog entry, and two changes in one entry make the reader untangle them.

---

## 3. Write the reader's own case

```txt
BAD: "a handler registered on several routes"
GOOD: "a handler registered on two buttons"
```

Why: the reader matches the entry against their own code. "Several" makes them do that work themselves.

---

## 4. Describe the mechanism once

Never list the fields it touched.

```txt
BAD: "`interactionDispatched.routeId`, `responseAttempted.routeId`, and the dispatch bag used to carry every route the class declares"
GOOD: "its route id joined both into `button:confirm,cancel`"
```

Why: a field list restates the diff. One sentence about the mechanism covers all of them.

---

## 5. Run cause into effect

Keep a thread between sentences.

```txt
BAD: "Clicking one used to put both on cooldown. Each gets its own instead."
GOOD: "Because its route id joined both into `button:confirm,cancel`, clicking either one put both on cooldown."
```

Why: splitting every clause to dodge connectors leaves stubs, and the reader has to rebuild the relation you cut out.

---

## 6. Match the connector to the relation

```txt
BAD: ", and now each has its own"
GOOD: "instead", or a fronted "Because ..."
```

`and` means "also". Here the second half replaces the first.

Why: the wrong connector asserts a relation that is not there.

---

## 7. Give a value a job

```txt
BAD: "Each gets its own instead, `button:confirm`."
GOOD: "Now it would just be `button:confirm`, for example."
```

Why: an id hanging off a comma doesn't attach to anything, so it reads as debris.

---

## 8. Mark an illustrative value as illustrative

```txt
BAD: "The id now reads `button:confirm`."
GOOD: "Now it would just be `button:confirm`, for example."
```

Why: the real value depends on which route matched. Stated flat, it reads as the only value.

---

## 9. Stop once the reader can derive the rest

```txt
BAD: "The id now reads `button:confirm`, so each button keeps its own."
GOOD: "Now it would just be `button:confirm`, for example."
```

Why: the previous sentence already said both went on cooldown. Narrowing the id makes the consequence the reader's next thought.

---

## 10. Fix the wording, keep the fact

```txt
BAD: deleting both example ids because the word "instead" appeared twice
```

Why: the ids are the greppable part. A repeated word is the cheaper thing to change.

---

## 11. Say that it changed

```txt
BAD: "A bot installs its SIGINT and SIGTERM handlers in `start()`."
GOOD: "A bot now installs its SIGINT and SIGTERM handlers in `start()`."
```

Read the other changesets in `.changeset/` first and match their tense.

Why: a plain present-tense sentence reads like docs describing how things always worked. A changelog reader scans for what moved, and `now`, `no longer`, or an opener like `Fixed` or `Added` tells them.

---

## 12. List a package only where the sentence is true for it

Every package in the frontmatter gets the whole summary in its changelog. Say a feature added a helper to `@seedcord/utils` and two error codes to `@seedcord/errors`. Each of those packages gets its own changeset saying what changed there, like "Added the error codes that `seedcord emojis` throws."

Why: people and coding agents read one package's changelog before they bump it. The full `seedcord emojis` paragraph in the `@seedcord/utils` changelog reads as if utils uploads emojis.

---

## 13. Leave edge cases to the docs

```txt
BAD: "It wraps each call that `core.kv` and a plugin's `this.kv` make to the kv driver, except listing a collection."
GOOD: "It wraps kv reads, writes, and deletes."
```

Write the claim so it's true for the common case, and stop. A case the reader rarely hits, an error wrapper, or an internal step belongs in the TSDoc, the guide, or the error message. When a reviewer says a sentence misses a case, narrow the claim until it's true. Adding the case as an exception is the wrong fix.

Why: the reader is deciding whether to upgrade. Each exception adds a sentence they have to check against their bot, and the docs already cover it where they'll hit it.

---

## 14. State the change, and skip what it lets you do

```txt
BAD: "`BuilderComponent` now builds overflow menus, collapsibles, and color pickers through the `overflow_menu`, `collapsible`, and `color_picker` keys."
GOOD: "Added `overflow_menu`, `collapsible`, and `color_picker` keys to `BuilderComponent`."
```

Why: the key names already say what they build. Saying it again pushes the names to the end of the sentence, and the names are what a reader searches for.

---

## 15. Scope the migration step to the code it changes

A breaking entry tells the reader the one step to take. Name exactly where the step applies.

```txt
BAD: "Replace `'button'` with `'actions'` in your code."
GOOD: "Renamed `'button'` to `'actions'` in `RowComponent` and its `super(...)` calls."
```

Why: the reader applies the step with find and replace. "In your code" also matches `BuilderComponent<'button'>`, which didn't change.

---

## The worked example

One real change, a `Cooldown` keyed a route id that a two-button handler shared. First draft through final.

First draft, rejected:

```md
**BREAKING:** A handler registered on several routes now reports the route that matched. `interactionDispatched.routeId`, `responseAttempted.routeId`, and the dispatch bag used to carry every route the class declares, joined with commas. A `Cooldown` on such a handler runs one window per route.
```

Middle draft, rejected. The maintainer said "I had to read it multiple times over":

```md
Fixed one click cooling down every route on a handler that covers several. The dispatch id now names the route that matched, `button:confirm` where it used to read `button:confirm,cancel`.
```

Accepted:

```md
**BREAKING:** Fixed the cooldown on a handler registered on two buttons. Because its route id joined both into `button:confirm,cancel`, clicking either one put both on cooldown. Now it would just be `button:confirm`, for example.
```

---

## Deduping before a release

The changelog credits each changeset to the PR whose commit added its file. `@changesets/git` finds that commit with `git log --diff-filter=AC --follow`, and `scripts/src/release/ChangelogRenderer.ts:20` reads the `(#N)` at the end of its subject.

- Rewrite the text in place, in the file from the PR you want credited, then delete the duplicates.
- A renamed file keeps its credit while its text is still close to the original. `--follow` matches a rename by content, so rename and rewrite in separate commits.
- Never write a new file to hold merged text. It would credit the dedupe PR.
- When one line covers two PRs, only the PR of the file you keep gets linked. Write the other one into the text as a bare `#N`.

---

## Related

- `writing-voice` for word choice and punctuation across every sentence in this repo.
- `release-version` for cutting the release and the pre-mode flows.

This skill covers what to put in a changeset. Those two cover how the words sound and how the release runs.
