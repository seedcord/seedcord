import type { IanaTimezone, Timezone } from './Timezone';
import type { CoreBase, Storable, Stored } from '@seedcord/core';
import type { Logger } from '@seedcord/logger';
import type { ValidDuration } from '@seedcord/utils';
import type { IsUnknown, RequireExactlyOne, Simplify } from 'type-fest';

/** Options for the {@link Tasks} plugin. */
export interface TasksOptions {
    /** The folder that holds your task classes, relative to `root` from `seedcord.config.ts`. */
    path: string;
    /** The timezone for every cron job that doesn't set its own. Defaults to the system's. */
    timezone?: IanaTimezone;
    /**
     * How long in-flight runs get to finish during shutdown, in milliseconds.
     *
     * @defaultValue `10_000`
     */
    timeout?: number;
    /**
     * Lets cron jobs and scheduled jobs run on their own under `seedcord dev`, where they otherwise wait.
     * `trigger()` still runs a task without data by hand.
     *
     * @defaultValue `false`
     */
    runInDev?: boolean;
}

/** The options `@RegisterTask` takes after a cron pattern. */
export interface TaskOptions<TZone extends string = string, TEvery extends string = string> {
    /**
     * The task's identity in logs, bus events, and stored jobs. Set it on a scheduled task to keep its
     * pending jobs working through a class rename.
     *
     * @defaultValue The class name.
     */
    key?: string;
    /** Overrides the plugin's `timezone` for this task. */
    timezone?: Timezone<TZone>;
    /**
     * Skips a cron or manual run before the previous run has finished, and calls `onOverrun()` for it.
     * With `protect` on, a job's run waits for the previous run to end because skipping it
     * would otherwise lose the job's data.
     *
     * @defaultValue `true`
     */
    protect?: boolean;
    /**
     * Starts the task's pattern paused. Call `resume()` to start it. Scheduled tasks and `trigger()`
     * still run the task.
     *
     * @defaultValue `false`
     */
    paused?: boolean;
    /**
     * Stops the task's pattern after this many runs. Skipped matches, `trigger()`, and scheduled jobs don't count.
     * With a `kv` driver, the plugin keeps the count through a restart.
     */
    maxRuns?: number;
    /**
     * The shortest time between two runs, in whole seconds, like `'90s'` or `'5m'`. Use it with a pattern
     * that matches every second because the task still only runs when its pattern matches.
     *
     * With `every: '90s'`:
     *
     * - If you restart the bot 30 seconds after a run, the task waits the other 60 seconds. This needs a `kv`
     *   driver. Without one, it runs at its next match.
     * - If you pause the task and call `resume()`, it runs at its next match.
     *
     * @example
     * ```ts
     * // runs every 90 seconds from 09:00 to 16:59
     * \@RegisterTask('* * 9-16 * * *', { every: '90s' })
     * ```
     */
    every?: ValidDuration<TEvery>;
    /**
     * The task doesn't run before this date. A pattern match exactly at this date runs.
     */
    startAt?: Date | string;
    /** The task doesn't run after this date. A pattern match exactly at this date doesn't run either. */
    stopAt?: Date | string;
}

type TaskRun = Simplify<
    { key: string; durationMs: number } & (
        | { trigger: 'scheduled'; jobId: string }
        | { trigger: 'cron' | 'manual'; jobId: null }
    ) &
        ({ outcome: 'finished' | 'interrupted' } | { outcome: 'failed'; error: Error })
>;

/** What started a run. */
export type TaskTrigger = TaskRun['trigger'];

// eslint-disable-next-line @typescript-eslint/no-invalid-void-type -- a task without data declares Task<void>
type NoData = void;

type IsNoData<TData> = [TData] extends [NoData] ? true : false;

/**
 * `TData` after its trip through the store. A `Date` in `TData` reads back as its ISO string, the
 * same as a record from a `KvCollection`. A job scheduled with `undefined` doesn't store any data and
 * reads back as `undefined`.
 */
export type TaskData<TData> =
    IsUnknown<TData> extends true
        ? unknown
        : IsNoData<TData> extends true
          ? NoData
          : Stored<Exclude<TData, undefined>> | Extract<TData, undefined>;

/** What the plugin passes to a task's constructor. */
export interface TaskContext<TData = unknown> {
    core: CoreBase;
    logger: Logger;
    key: string;
    data: TaskData<TData>;
    signal: AbortSignal;
    startedAt: Date;
    trigger: TaskTrigger;
}

/** When a scheduled task runs. Pass `in` or `at`. */
export type When<TIn extends string = string> = RequireExactlyOne<{ in: ValidDuration<TIn>; at: Date | number }>;

/** The options `schedule()` takes. `data` follows the task's type argument. */
export type ScheduleOptions<TData, TIn extends string = string> = When<TIn> &
    (IsNoData<TData> extends true ? { data?: never } : { data: Storable<TData, 'task data'> });

/** One cron job as `crons()` reports it. */
export interface CronStatus {
    key: string;
    pattern: string;
    timezone: string | undefined;
    /** Whether the pattern's timer is on. `false` before `ready()`, during a pause, and once it doesn't have any runs left. */
    active: boolean;
    busy: boolean;
    nextRun: Date | null;
    /**
     * When the pattern last started a run, or `null` before its first run. With a `kv` driver, this can be
     * a run from before the bot restarted.
     */
    previousRun: Date | null;
}

/** One scheduled task waiting to run. */
export interface ScheduledJob {
    id: string;
    key: string;
    at: Date;
}

declare module '@seedcord/core' {
    interface Subscriptions {
        /** A task run ended. `outcome` is `'finished'` if it returned, `'failed'` if it threw, and `'interrupted'` if it threw after shutdown aborted it. */
        taskRan: TaskRun;
    }
}
