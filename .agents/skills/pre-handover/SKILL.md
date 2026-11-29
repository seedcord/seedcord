---
name: pre-handover
description: Use this before handing a chunk of code to the maintainer for review or commit, and when they ask for "the checks". A short list of passes over your own diff that catch reinvented helpers, patches in place of root fixes, and shortcut nullability.
---

# Pre-handover checks

Run these on your own diff before you hand it over. Fix what each one finds, then run the whole list again, since every fix adds code that no pass has read yet. Report what each pass found, or that it found nothing.

- **Self-review loop.** Read the whole diff, fix what looks off, and read it again. Stop when a full read finds nothing.
- **Dependencies first.** Search type-fest, es-toolkit, and the TypeScript and Node built-ins for anything you wrote by hand. [Check 9](../code-quality/PREVENT-REINVENTION.md#9-does-a-dependency-already-in-the-tree-export-it) has the steps.
- **`@seedcord/utils` first.** Search it for a helper that does the job before you write one. Especially anything related to paths and file operations.
- **Existing code first.** Look for code in the repo that already asks the same question or does the same job. One rule gets one place.
- **Root fix, never a patch.** For each fix, find the line that writes the bad value and fix it there. Fixing only the spot where the value breaks leaves the bad write in place. [DESIGN.md](../code-quality/DESIGN.md) rules 1 and 2 cover this. One source of truth per piece of logic, if applicable. Mostly is.
- **No shortcut branching or nullability.** Each `?.`, `??`, optional field, or branch you added needs a real input that reaches it. Delete the ones without one, or give the value a real default. [FAIL-FAST-RULES.md](../code-quality/FAIL-FAST-RULES.md) covers when a `?.` is right.
