---
name: release-version
description: Release seedcord's packages through changesets pre mode. Cut a prerelease or a release candidate from the long-lived `next` branch, graduate it to a stable release on `main`, then re-sync `next`. Use for any seedcord release on the `next` line.
---

# Releasing seedcord (prerelease, graduate, re-sync)

## Mental model

- `next` is the prerelease line. Its publishes go to the `next` dist-tag as `X.Y.Z-next.N`.
- While `.changeset/pre.json` has the tag `rc`, `next` publishes release candidates as `X.Y.Z-rc.N`. Pre mode covers the whole repo. Plugins and tooling packages get `-rc.N` versions too when `cs:version` bumps them.
- `main` is stable. Its publishes go to `latest` as a clean `X.Y.Z`.
- seedcord is a monorepo, so one release versions and publishes every package that has a pending changeset at once, under the `@seedcord` scope (plus the unscoped `seedcord`). From the 1.0 release candidate on, the `fixed` group in `.changeset/config.json` keeps the framework packages on one version, so a bump to any of them bumps all of them. Flow 1b sets the group. Leave `fixed` empty before that because a group would pull every framework package to the highest version in it on the next `cs:version`.
- Publishing is CI-only. `.github/workflows/publish.yml` runs after the `checks` workflow finishes green on `main` or `next`, through a `workflow_run` trigger, then hands off to `changesets/action`, which runs `vp run release` and publishes. You version locally with `vp run cs:version`. CI never versions and never opens a release PR, and a push with changesets still pending skips the publish. A `docs-publish` job then syncs docs to R2 and calls `docs-deploy`, which renders every docs page, uploads them to R2, and deploys the docs Worker.
- Each published version belongs to a release channel, read from its prerelease id: `1.0.0` is stable, `1.0.0-rc.2` is rc, and `0.9.0-next.0` is next. `scripts/src/release/ReleaseChannel.ts` holds the channels, and every step after the publish reads them from the version. A pre tag without a channel stops the publish, so add the channel first.
- After the publish, a `dist-tags` job runs `npm dist-tag` for every published package. A release candidate moves `latest` and `next` to the rc. A stable version moves `next` to it and removes the `rc` tag from a package that has one. A next prerelease keeps the `next` tag that changesets published it under. The job authenticates through OIDC, so every package's trusted publisher on npmjs.com needs **Allow npm dist-tag** ticked.
- A publish with a stable version or a release candidate gets one `release-YYYY.MM.DD` tag and one GitHub release from the `github-release` job. GitHub shows an rc's release as the latest release, the same as npm's `latest` tag. The job creates them with the `RELEASE_TOKEN` repository secret, so the release shows the maintainer as its author. That secret is a fine-grained token of theirs with Contents and Workflows read and write. A publish of only next prereleases gets neither.
- `vp run release:gate` runs `scripts/src/release/publishSkipReason.ts`. It skips the publish while a changeset is pending, and on every branch except the channel's own: `main` for stable, `next` for a prerelease. So `next` outside pre mode, `main` in pre mode, and every other branch skip.
- npm's OIDC trusted publishing is bound to `publish.yml` by its filename. Renaming the workflow breaks publishing.
- A published version is permanent on npm. Only the dist-tag can move.

## Before any flow, check what will bump

`vp run cs:status` writes `.changeset/status.json`. Two seedcord quirks:

- It reads only git-tracked changeset files, so `git add .changeset` first or a new `.md` is invisible to it.
- On the `next` line, run `vp run cs:status --since next` so the baseline is the prerelease tip. The config `baseBranch` is `main`, so the default compares against stable.

## Preview the GitHub release post

`vp run release:preview` writes the post for the stable release on `main` to `release.md`, and `vp run release:preview --pre` writes the one for the next prerelease. It checks `HEAD` out into a temporary worktree, then runs `vp install`, builds the packages that the scripts import, and runs `cs:status`, `cs:version` and `release:notes` there, so it doesn't mess with your active checkout. It skips uncommitted changesets.

The post lists what changed since the last GitHub release. After a release candidate, the stable post skips every entry from the rc's post. Its version table starts at the rc, like `1.0.0-rc.1 → 1.0.0`. The package's `CHANGELOG.md` still has every entry under the stable version.

`release:notes` on its own reads `.changeset/status.json` when you don't pass a `--published` flag. CI runs `release:github` with `--published` set to the release plan, and it builds the same notes.

## Pushing to `main` and `next`

The `Require PR for main or next` ruleset covers both branches. It requires a pull request, linear history and signed commits, and it lets admins bypass all three. Every direct `git push` below, and every `git merge` that makes a merge commit, needs that bypass.

## Flow 1, cut a prerelease from `next`

The publish ends on the `next` dist-tag as `X.Y.Z-next.N`. The changesets must already be on `next`.

```sh
git switch next && git pull
vp run cs:version                    # bump every pending package to X.Y.Z-next.N and tidy the changelogs
vp install                           # rewrite internal ranges into the lockfile
git add .changeset                   # pre mode moves each used changeset into .changeset/pre/, which -a would skip
git commit -am "chore(release): version packages"
git push origin next                 # no changesets pending, so publish.yml publishes directly
```

Then confirm the tag moved:

```sh
npm dist-tag ls seedcord             # and each other bumped package; check next moved and latest did not
```

## Flow 1b, cut a release candidate from `next`

A release candidate comes from `next` like any prerelease, with `rc` as the pre tag. The first one sets the fixed group, switches the tag, and adds the changeset that takes the framework to a new major.

```sh
git switch next && git pull
# set "fixed" in .changeset/config.json to the framework packages that share one version
vp run cs:exit                       # pre enter refuses while the mode is pre
vp exec changeset pre enter rc
# add a major changeset on one package of the fixed group. a 0.x package's summary has to mention 1.0.0
vp run cs:version                    # the fixed group moves to X.0.0-rc.N, and every other bumped package gets -rc.N
vp install
git add .changeset
git commit -am "chore(release): version packages"
git push origin next
```

Changesets keeps the prerelease number across the tag switch. `cs:version` takes a package on `0.26.0-next.3` to `1.0.0-rc.4`, and only a package on a stable version starts at `-rc.0`.

Each later rc follows Flow 1 with the tag left on `rc`. A breaking change can still go out in an rc as a minor changeset because the lint lets an `X.0.0-` prerelease break in a minor.

Once the publish finishes, check that all three tags point at the rc:

```sh
npm dist-tag ls seedcord             # latest, next and rc all on X.0.0-rc.N
```

Graduate with Flow 2 once the rc is final, then re-enter `next` with Flow 3.

## Flow 2, graduate `next` to stable

Run on `main` so the clean version reaches `latest`. Exiting pre mode and versioning on `next` would make the gate skip the publish, so graduate here.

```sh
git switch main && git pull
git merge next                       # resolve any changelog or pre.json conflicts
vp run cs:exit                       # set pre.json to exit mode, then review the changesets in .changeset/pre/
vp run cs:version                    # write the clean X.Y.Z and delete the superseded prerelease sections
vp install                           # update the lockfile
git add .changeset
git commit -am "chore(release): version packages"
git push origin main
```

Then **wait for the `main` publish workflow to finish green** because CI does the actual publish.

```sh
npm dist-tag ls seedcord             # latest and next point at the clean X.Y.Z, and rc is removed
```

## Flow 3, re-sync `next` after the stable release

Bring the clean version back and re-enter pre mode for the next cycle.

```sh
git switch next && git pull
git merge main                       # brings the clean versions and changelogs
vp run cs:enter                      # re-enter pre mode
git add .changeset/pre.json          # pre enter writes a new file, -a would skip it
git commit -m "chore: re-enter pre mode"
git push origin next
```

This push doesn't publish anything (the versions are already on `latest`), and the gate lets it through because `next` is back in pre mode.

## Adding a new package to the release line

A new published package needs one thing before its first release:

- Its first publish cannot be done locally with provenance because provenance needs the CI OIDC environment. If you must publish it by hand once, use `pnpm publish --filter @seedcord/newpkg --no-provenance`. Prefer letting CI do it.

Confirm the package is public (the changesets config sets `access: "public"`) before the first publish. Its trusted publisher on npmjs.com needs both **Allow npm publish** and **Allow npm dist-tag**, otherwise the `dist-tags` job fails on it. `turbo/generators/README.md` step 10 has the setup.

## If a publish gets the wrong tag

Move the tag. You cannot delete or replace the version itself.

```sh
vp pm dist-tag add seedcord@X.Y.Z latest
vp pm dist-tag ls seedcord
```

A bad rc moves `latest` on every package it published. Point `latest` back at each package's last stable version, like `seedcord@0.25.1` or `@seedcord/core@0.15.0`, and leave `next` and `rc` on the rc. `vp pm view <pkg> versions` lists them.

```sh
vp pm dist-tag add <pkg>@<last stable> latest
```

## Don't

- Don't run `changeset pre exit` or `cs:version` on `next` to make a stable release. Graduate on `main` (Flow 2). The gate refuses a non-pre publish on `next`.
- Don't run `changeset version` directly. Node cannot load the TypeScript changelog module without `--import vite-plus/register`, and the changelogs skip the tidy pass.
- Don't run `npm publish`, `pnpm publish` or `vp pm publish` by hand, except for a new package's first release. CI publishes through changesets.
- Don't push `main` while it is in pre mode. Exit pre mode first.
- Don't add a new changeset between versioning and the publish. The gate skips the publish while one is pending, and the next versioning run bumps past the skipped version.
- Don't rename `.github/workflows/publish.yml`. Its filename is bound to the npm OIDC trust.

## Related

- Changesets prerelease docs, <https://github.com/changesets/changesets/blob/main/docs/prereleases.md>
- The publish workflow, `.github/workflows/publish.yml`, its gate, `scripts/src/release/publishSkipReason.ts`, and the channels, `scripts/src/release/ReleaseChannel.ts`.
