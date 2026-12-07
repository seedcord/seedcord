# @seedcord/telemetry

This Worker runs at `seedcord.org/telemetry`. It receives the seedcord CLI's anonymous usage data and stores each event as a row in D1. The CLI only sends after someone opts in.

## What it checks

The Worker parses each event with the `usageEvent` schema from `@seedcord/cli-prompts/usage`, the same schema the CLI builds events from. It refuses an event that has an unknown field, a value outside its list, or a string past its cap. It also refuses a version that isn't on npm (`create-seedcord` for a `create` event, `seedcord` for the rest), a body over 2 KiB, and an IP past 60 events a minute.

## Columns

The migration in `migrations/` creates the `runs` table. The Worker stores one row per CLI run.

<!-- prettier-ignore-start -->

| column | value |
| --- | --- |
| `at` | when the Worker stored the row, in UTC |
| `command` | the command, like `dev` or `build` |
| `version` | the seedcord version |
| `node` | the Node version |
| `bun` | the Bun version, or null |
| `os` | the OS, from `process.platform` |
| `package_manager` | the package manager, or null |
| `ran_by` | `agent`, `ci` or `person` |
| `duration_ms` | how long the command took, in milliseconds |
| `error_codes` | a JSON array of the seedcord error codes the run threw |
| `transport` | `gateway`, `http`, or null |
| `runtime` | `server`, `edge`, or null |
| `plugins` | a JSON array of the first-party plugins |
| `machine_id` | the machine id, or null in CI |

<!-- prettier-ignore-end -->

Change the table with a new migration in `migrations/`.

## Queries

`queries/` contains the SQL queries we run often. `json_each()` reads the two JSON columns. Run one against production, or add `--env next` for the next database:

```sh
vp -C apps/telemetry run query queries/top-errors.sql
vp -C apps/telemetry run query queries/top-errors.sql --env next
```

The script passes the file through `--command`. With `--file`, wrangler imports the file. D1 doesn't serve the Worker's queries until the import finishes.

The query in `machines.sql` counts a machine only after it has sent on two different days. Anyone can post events, so leave one-off ids out of any count you act on.

## Deploying

CI runs `telemetry-deploy.yml`. It applies the migrations, then deploys the Worker the same way it deploys the sites. After a push to `next`, CI deploys to `next.seedcord.org/telemetry`, which writes to the `seedcord-usage-next` database. After a push to `main`, CI deploys to `seedcord.org/telemetry`, which writes to `seedcord-usage`.

A prerelease CLI, one with `-next` in its version, sends to `next.seedcord.org/telemetry`. That Worker deploys from the same branch as the prerelease, so its schema accepts every new command and plugin. A stable CLI sends to `seedcord.org/telemetry`. `releaseSites()` in `@seedcord/brand` picks the address.
