---
name: pre-handover
description: Use this before handing a chunk of code to the maintainer for review or commit, and when they ask for "the checks". A short list of passes over your own diff that catch reinvented helpers, patches in place of root fixes, and shortcut nullability.
---

# Pre-handover checks

Run these on your own diff before you hand it over. Fix what each one finds. Every fix adds lines the earlier passes haven't read, so run again each pass the fix can reach. Report what each pass found, including the passes that came back clean.

A fix that only rewords text reruns the self-review read, Vale on the files it touched, and `vp run lint:prose`. It also reruns `vp run lint:changesets` when it touched a changeset. Rewording covers comment text, TSDoc text, test names, changesets, and prose in markdown.

Any other fix reruns the whole list. Three edits look like rewording and still need it:

- An error message or another string the code reads. A test can assert it.
- A TSDoc tag added or removed. The docs build reads the tags.
- A code sample in TSDoc or a guide fence. The docs build compiles it.

The passes:

- **Self-review loop.** Read the whole diff, fix what looks off, and read it again. Stop once you can read it end to end without fixing anything.
- **Dependencies first.** Search type-fest, es-toolkit, and the TypeScript and Node built-ins for anything you wrote by hand. [Check 9](../code-quality/PREVENT-REINVENTION.md#9-does-a-dependency-already-in-the-tree-export-it) has the steps.
- **`@seedcord/utils` first.** Search it for a helper that does the job before you write one. Especially anything related to paths and file operations.
- **Existing code first.** Look for code in the repo that already asks the same question or does the same job. One rule gets one place.
- **Root fix, never a patch.** For each fix, find the line that writes the bad value and fix it there. Fixing only the spot where the value breaks leaves the bad write in place. [DESIGN.md](../code-quality/DESIGN.md) rules 1 and 2 cover this. Give each piece of logic one source of truth.
- **No shortcut branching or nullability.** Each `?.`, `??`, optional field, or branch in your diff needs a real input that reaches it, including one that you only moved. Delete the ones without one, or give the value a real default. [FAIL-FAST-RULES.md](../code-quality/FAIL-FAST-RULES.md) covers when a `?.` is right.
- **No copied internals.** If you worked out a value from another file's internals, put it in one shared place and have both files read it.
- **Hot paths cost little.** When code runs on every event, request, item, or frame, it has to do each piece of work once, and only when something reads the result. Measure it before you hand it over.
- **Every consumer still works.** If other packages or apps use what you changed, run each one and check that it behaves as before. A passing `tc` only proves the types.
- **Every case it runs in.** Try your change on both transports, each runtime, each input shape, and each visual state that applies before you say how it behaves.
- **The gates.** Run `vp run check` IFF not already done on each package you touched and on its consumers. Then run `vp run knip`, `vp run react-doctor`, and `vp exec vale --minAlertLevel=suggestion` on the changed files, and report what each one printed.
