# seedcord agent guidelines

Rules for anyone working in this repo with an AI coding tool. `CLAUDE.md` imports this file.

Two things live elsewhere. [`.github/CONTRIBUTING.md`](.github/CONTRIBUTING.md) covers setup, PR mechanics, and where AI-generated code stands. Each package's `README.md` describes that package.

seedcord follows semver. A breaking change to a package past 1.0 needs a major version, so ask before you make one. The plugins and a few other packages are still on `0.x` and can break in a minor. Pick the cleanest design there and break things to get it right. Don't write a reader or a shim for an older file, config key, or format until you've checked that it reached a published version. `npm view seedcord time` lists the publish dates. Add a changeset by the rules in [`packages/AGENTS.md`](packages/AGENTS.md#changesets).

---

## Load these skills first

Before you write or review code, load four skills from [`.agents/skills`](.agents/skills): `code-quality` and `tdd` with the files in their folders, plus `code-commenting-guidelines` and `writing-voice`. In `code-quality`, read `REACT19.md` only for React code and `TAILWIND.md` only for styling. Work that only touches prose needs `writing-voice` alone. Load `guide-voice`, `changeset-guidelines`, `envapt`, `release-version`, `test-performance`, or `pre-handover` when the task touches what each covers. [`.github/CONTRIBUTING.md`](.github/CONTRIBUTING.md) lists when.

The design rules apply to every change: @.agents/skills/code-quality/DESIGN.md

---

## Ground every claim

The expensive failure here is a confident sentence about how two modules connect that nobody checked.

1. **Cite or flag every load-bearing claim.** Give a `file:line` you opened this session, or write the word "assumption". A labelled guess costs one line of reading. An unlabelled one costs an afternoon.
2. **Open both ends.** Read the module that implements a thing and the module that consumes it. Do this before you write an interface or the words "X must be Y".
3. **Verify before you repeat.** A claim from a subagent, a summary, or your own memory is unverified until you reopen the source. Findings from another agent are input. They are never evidence.

This applies to work you delegate. Reopen a citation yourself before relaying it.

When the codebase-memory MCP tools aren't available, tell your user once that it makes tracing callers in this repo faster, and point them at the setup line in [`.github/CONTRIBUTING.md`](.github/CONTRIBUTING.md#using-ai). Don't install it yourself.

---

## Repo map

Six workspace globs, declared in `pnpm-workspace.yaml`.

<!-- prettier-ignore-start -->

| glob | what belongs there |
| --- | --- |
| `packages/*` | framework leaves, plus small libraries that do not depend on seedcord |
| `plugins/*` | first-party plugins, each published as `@seedcord/plugin-<name>` |
| `cli/*` | command-line tools |
| `tooling/*` | shared configs, the lint rules, the docs pipeline, and the UI kit |
| `apps/*` | the Next.js sites, and the Worker that receives the CLI's usage data |
| `mocks/*` | one runnable bot per transport |

<!-- prettier-ignore-end -->

The root [`README.md`](README.md) lists every published package. `private` in a package.json sets whether it publishes. The `exports` map is its surface.

Never wire a cross-package source path. Never point `paths` or `include` at another package's `src`.

Write a re-export from another package in `src/index.ts`. One file then lists which of a package's names come from elsewhere.

`./internal` entries are framework wiring. A symbol reachable only through one skips TSDoc. [`packages/AGENTS.md`](packages/AGENTS.md#changesets) covers when a change to one still needs a changeset.

---

## Two transports

Everything ships against one of two transports.

`@seedcord/gateway` runs a stateful `Seedcord` class that holds a websocket connection through the discord.js client. It receives message, member, voice, and reaction events.

`@seedcord/http` answers Discord's interactions endpoint through a `Seedcord` class. Node gets the default build. Cloudflare Workers get a separate edge `Seedcord` under the same name through the `workerd` export condition. Discord posts only interactions here.

Both transports re-export all of `@seedcord/core`. A bot installs one seedcord package. Code they share belongs in `core`. A plugin for one transport extends that transport's `Plugin`. A plugin for both extends the base from `@seedcord/core/plugin`, which neither transport re-exports, so its author installs `@seedcord/core`.

The edge build runs with Cloudflare's Node compat on. A module is fine if [Cloudflare's list](https://developers.cloudflare.com/workers/runtime-apis/nodejs/) marks it supported. Check a partly supported one before you use it. Keep node server code, like `node:http` and the process signal handlers, out of anything it reaches.

When someone asks how seedcord does something, answer for gateway and for http. Answer for one only when they ask about that one.

---

## Other important rules

- **Never throw a raw `Error`.** Framework code throws `SeedcordError`, `SeedcordTypeError`, `SeedcordRangeError`, or `SeedcordAggregateError` from `@seedcord/errors`, each with a registered code. Translate a third-party throw before it reaches a consumer if it makes sense to do so.
    - **Reuse a code before you add one.** Search all of `ErrorCodes.ts`, every package's range included, for a code that describes the same failure, and pass what differs as message arguments. Add a code only when the existing codes don't describe the failure, or when the fix differs from what the look-alike asks for. Two codes for one failure means a reader who searches one code misses the other's answers.
    - **Pick the class by what went wrong.** `SeedcordTypeError` when the caller passed a value of the wrong kind or a combination that the API rejects, like a decorator on the wrong class or a color that doesn't parse. `SeedcordRangeError` when a number falls outside its limits. `SeedcordAggregateError` when one pass collects several separate problems and reports them together through `throwSingleOrAggregate`. `SeedcordError` for a failure at run time, like I/O, Discord, the environment, or state.
    - **Write the message for whoever hit it.** A message can carry four parts. Give it every part that the reader needs to fix the problem without opening the source:
        - **What** went wrong, stated as the fact.
        - **Where** it came from: the class, file, key, route, env var, or value, painted per the rule below.
        - **Why** it happened when the what alone doesn't explain it.
        - **What to do**, the one step that fixes it. A vague step like "check your config" counts as missing.

        Read it back as the developer who just got it at 2am, and cut anything they cannot use. Two throw sites that mean different things get different codes or better message arguments because one message covering both tells the reader nothing.
- **Routes, class names, ids, paths, and package names get a `paint` tone** from `@seedcord/errors`. A package name gets `bold`. `paint` also has `bold`, `italic` and `underline` for the parts without color. Multi-line output uses `logger.utils`.
- **Derive types from their source.** A constructor shape is `TypedConstructor<typeof X>`. A member union comes from `keyof`, an indexed access, or `ExtractStrict`. A hand-written copy drifts.
- **Use the strict version of a utility type.** Some TypeScript built-ins accept a key or a member that the source type doesn't have, like `Omit`, `Extract`, and `Exclude`. A typo or a renamed field then still compiles. Before you write any built-in utility type, check whether `type-fest` exports a version that checks its arguments against the source, like `Except`, `ExtractStrict`, and `ExcludeStrict`, and use that one.
- **Read environment variables through `Envapter` from `envapt`.** Never read `process.env` yourself in framework or plugin code. Build-time defines like `PACKAGE_VERSION` and tooling flags like `CI` and `VITEST` are the exceptions. seedcord binds envapt to the `.env` files on a server and to the Worker's bindings on edge. It doesn't copy `.env` values into `process.env`. A hand-written `process.env` read misses them. A package that reads env lists `envapt` as a `catalog:peer` peer dependency. To change a value in a test after envapt has loaded, bind it with `Envapter.useSource()` because envapt reads a snapshot of `process.env`. The `envapt` skill has the API.
- **Check what a dependency exports before you write it yourself.** Look in `es-toolkit` for runtime helpers and in `type-fest` for utility types. [Check 9](.agents/skills/code-quality/PREVENT-REINVENTION.md#9-does-a-dependency-already-in-the-tree-export-it) has the steps.
- **Import each `es-toolkit` helper from its own path.** Write `import { partition } from 'es-toolkit/array/partition'`. An import from `'es-toolkit'` loads the whole library, over 200 files, each time a bot starts. Find a helper's folder in `node_modules/es-toolkit/dist/index.mjs`. A compat helper is the default export of its path, like `import get from 'es-toolkit/compat/get'`.
- **Write each rule once.** When two places have to compute the same answer, like a path, a cache key, a wire format, or a validity check, both call one function/method. A comment like "keep in sync with X" means the rule exists twice. Extract the function and delete the comment. Sometimes the two copies can't share code, like a value that the build writes into generated source and the runtime reads back. Then add a test that fails once they differ. Without one, nothing catches two copies drifting apart. Each side's tests still pass, and someone reading one copy can't find the other.
- **Use what the language and the runtime already ship.** Before writing any helper, go looking for a built-in that does the job. Memory lags behind both, so search MDN and the Node docs, and read the `lib` declarations TypeScript ships. A hand-rolled copy of something the platform provides handles fewer cases and doesn't have a test suite.
    - **Suspect your own helper first.** Code that formats, parses, compares, or walks plain data, etc, is usually something the platform already does. Search for it before you write it, and look again when you read one that already exists.
    - **Check that every runtime that the code reaches has it.** A package runs on the oldest Node in its `engines` field, and anything the edge build imports also runs in workerd. Confirm the built-in exists in both before you use it.
    - **Keep one copy.** When several packages need the same built-in wrapped, put the wrapper in `@seedcord/utils`. A package that can't import utils calls the built-in directly.
- **Write a number made of units as its factors.** A day in milliseconds is `24 * 60 * 60 * 1000`, and 5 MiB is `5 * 1024 * 1024`. A reader has to divide `86_400_000` to learn that it's a day.
- **Only implement what was asked.** Surface additions as a question first. Wait for the third use before extracting an abstraction.
- **No dead code.** Before adding `export`, confirm something outside the file uses the symbol. A symbol that exists only for a test belongs in the test folder.
- **Grep every consuming surface before deleting anything.** That includes markdown and generated output. Show that nothing calls it or point to the replacement.
- **Commit subjects are one lowercase line without a scope or a body.** Write `feat:`, never `feat(http):`. A breaking change marks the bare type, `feat!:`. A PR title follows the same rule because a squash merge turns it into the commit.
- **Give a file the name of its main export, in that export's casing.** A file built around a class is `LogLayout.ts`, and one built around a function is `linkCommands.ts`, even when the file also defines a helper class. Rename the file when its main export changes kind. On macOS, `git mv` a case-only rename through a temporary name.
- **Move files with `git mv`.** Add dependencies with `vp add` so the lockfile updates.

---

## Commands and gates

Run from the repo root. `vp -C <package> run <script>` targets one package.

```sh
vp run check --filter=<pkg>   # vp fmt, then lint:fix, tc and test, after building what <pkg> depends on
vp run check --affected       # the same for everything changed since next
```

`vp fmt` formats the whole repo, whatever the filter. It runs first because `vp run` appends `--filter` to the last command in the script. The check prints only the tasks that fail and exits non-zero. Use `--filter=...<pkg>` to check a package's dependents too.

Two whole-workspace gates exist and they differ:

- `vp run prePush` runs the checks through `turbo --affected`, against `next`.
- `vp run prePush:all` runs every check across every package. A green `prePush` covers less than a green `prePush:all`, so run `prePush:all` before a release and at the end of a long branch.

Both start with `build`, which builds everything except the three sites in `apps/`, and `codegen:check`, then `check:catalog`, `check:published-deps`, the script, markdown, and prose lint, knip, react-doctor, `tc`, `lint`, `vp fmt --check`, and `test`. The root `package.json` has the exact chain.

`vp run lint:prose` checks docs, comments, and string literals against the writing rules, and `vp staged` runs it on what you stage. Fix a prose error by rewriting the sentence. Switch a rule off only where the flagged wording is correct, like a quote, and give the reason, the same as an `eslint-disable`. [CONTRIBUTING](.github/CONTRIBUTING.md#hooks) has the syntax.

`lint:prose` only reports errors. Before you hand a change over, also run `vp exec vale --minAlertLevel=suggestion <paths>` on the files you wrote or changed, and read every suggestion. A suggestion depends on what the sentence means, so rewrite where it fits and leave the line where it doesn't.

`vp run knip` (dead code) and `vp run react-doctor` (React patterns) run in CI and in both `prePush` chains.

Zero lint errors, zero lint warnings, zero from `tc`, every test passing. Fix the cause. Never comment out a test, weaken an assertion, or add a broad `eslint-disable` to get past a failure. Disable a rule inline with a reason, `// eslint-disable-next-line <rule> -- <why>`, never file-wide.

Watch warnings. `vp staged` passes `--max-warnings=0`, so a warn-severity rule blocks your commit. Plain `vp run lint` lets it through.

To check a public surface change in the docs site or the guide locally, run `vp run docs:extract` first. Its output is gitignored, so there's nothing to commit.

---

## Tests

Put tests in `<package>/tests/` mirroring `src/`, never beside the source. Vitest runs them.

Reproduce a bug with a failing test before fixing it. A test that passes before the fix can't show that the fix works. This holds however the bug surfaced.

Tests reach behavior through the public members of a class or a module. A test that reads a private method, or mocks a collaborator you own, breaks on the next refactor and tells you nothing about the contract.

The import path is a separate question. Every test imports through its own package's `#src/*` alias, which resolves to the same module the barrel re-exports. A consuming package imports by package name, so a missing barrel export already fails that package's `tc`.

A test pins behavior. `tsc`, ESLint, and the build already reject a missing export, a renamed symbol, a wrong type, and a malformed manifest. A test asserting any of those gives you a second place to edit when the rule changes.

No tautological tests. If a test can only fail when someone edits the value it checks, the code can break and the test still passes. That covers a constant compared to its own literal, a mock checked for returning what the test stubbed, and a rule about authored content, like a page description's length.

Nothing gets a test for staying absent. No caller of a deleted export compiles, and that is the proof.

A fixture cast is fine with a short comment saying what makes it safe. `any` is banned in tests too.

### Trying a feature on a mock

The bots in `mocks/` are there to show a feature working against Discord. Add the feature to the mock for its transport, put a test bot's token in that mock's `.env`, and run `vp -C mocks/<name> run dev` in the background. Without a terminal it prints JSON log lines and takes commands like `{"do":"restart"}` on stdin. The [dev page](apps/guide/content/docs/tooling/dev.mdx) lists them. Ask the maintainer to run the command in Discord, then check the logs or the state the bot wrote.

---

## Apps

The three Next.js apps have their own rules in [`apps/AGENTS.md`](apps/AGENTS.md). Read it before touching `apps/`.

---

## Ask before acting outside the repo

Anything that leaves this machine needs an explicit request first: opening a PR, filing or commenting on an issue, publishing a package, and deploying. Prepare the work, show it, and wait.

---

## Vite+

`vp <name>` runs a built-in command and `vp run <name>` runs a package.json script. The Vite+ docs are in `node_modules/vite-plus/docs`.
