import { SeedcordErrorCode, paint } from '@seedcord/errors';
import { SeedcordRangeError, SeedcordTypeError } from '@seedcord/errors/internal';
import { keepDefined, parseDuration } from '@seedcord/utils';
import { asError } from '@seedcord/utils/internal';
import { Cron, CronDate } from 'croner';
import { omit } from 'es-toolkit';

import { CronJob } from './CronJob';
import { requireTimezone } from './requireTimezone';

import type { CronRecord } from './CronJob';
import type { TaskMetadata } from './decorators/RegisterTask';
import type { CronEntry, CronSlot, LoadedTask, TaskRegistry, TaskSlot } from './TaskRegistry';
import type { TaskRunner } from './TaskRunner';
import type { CronStatus } from './types/Tasks';
import type { KvCollection } from '@seedcord/core';
import type { ExtractStrict } from 'type-fest';

type CronMetadata = ExtractStrict<TaskMetadata, { kind: 'cron' }>;
type DateOption = keyof Pick<CronMetadata, 'startAt' | 'stopAt'>;

const SECOND_MS = 1000;

export class CronTasks {
    private started = false;
    // keeps the records across jobs because seedcord dev builds a new job each time it reloads a task file
    private readonly saved = new Map<string, CronRecord>();

    constructor(
        private readonly registry: TaskRegistry,
        private readonly runner: TaskRunner,
        private readonly records: KvCollection<CronRecord>,
        private readonly defaultTimezone: string | undefined,
        private readonly heldInDev: boolean
    ) {}

    public get size(): number {
        return this.registry.cronSlots().length;
    }

    public async load(): Promise<void> {
        for await (const [key, record] of this.records.entries()) {
            // a saved resume() doesn't apply under seedcord dev because dev holds every cron task at startup
            const resumed = record.paused === false;
            this.saved.set(key, this.heldInDev && resumed ? omit(record, ['paused']) : record);
        }
    }

    public build(loaded: LoadedTask, meta: CronMetadata): CronEntry {
        const { key, file } = loaded;
        const { pattern } = meta;

        // the constructor has already checked the plugin's timezone
        requireTimezone(optionOf(loaded, 'timezone'), meta.timezone);

        // croner treats a string with a colon as a one-off date
        if (pattern.includes(':')) {
            throw new SeedcordTypeError(SeedcordErrorCode.PluginTasksInvalidOption, [
                optionOf(loaded, 'pattern'),
                pattern,
                `That's a date, which croner would run once. For a task that runs once, call ${paint.bold('schedule()')}.`
            ]);
        }

        if (meta.maxRuns !== undefined && !(Number.isSafeInteger(meta.maxRuns) && meta.maxRuns >= 1)) {
            throw new SeedcordRangeError(SeedcordErrorCode.PluginTasksInvalidOption, [
                optionOf(loaded, 'maxRuns'),
                String(meta.maxRuns),
                'Pass a whole number of 1 or more, or leave it out for no limit.'
            ]);
        }

        const gap = meta.every === undefined ? {} : { interval: readEvery(loaded, meta.every) };
        const timezone = meta.timezone ?? this.defaultTimezone;
        const startMs = checkDates(loaded, meta, timezone);

        const run = async (claim: () => boolean): Promise<void> => {
            await this.runner.run(loaded, { trigger: 'cron', jobId: null }, undefined, claim);
        };
        const build = (gapFrom: number | null): Cron => {
            const afterGap = gapFrom !== null && gap.interval !== undefined ? gapFrom + gap.interval * SECOND_MS : 0;
            const earliest = Math.max(startMs ?? 0, afterGap);
            return new Cron(pattern, {
                ...gap,
                ...keepDefined({ timezone, stopAt: meta.stopAt }),
                // croner waits up to one interval before the first run if startAt has passed
                ...(earliest > Date.now() && { startAt: new Date(earliest) })
            });
        };

        const save = (record: CronRecord): void => {
            this.saved.set(key, record);
            const write = this.records.set(key, record).catch((error: unknown) => {
                loaded.logger.error(`couldn't save the cron state for ${paint.sky(key)}`, error);
            });
            void this.runner.track(write);
        };

        const previous = this.saved.get(key);
        const patternChanged = previous !== undefined && previous.pattern !== pattern;
        const record = !previous || patternChanged ? freshRecord(pattern, previous?.paused) : previous;
        const startsPaused = (meta.paused ?? false) || this.heldInDev;

        let job: CronJob;

        try {
            job = new CronJob(build, run, { ...meta, startsPaused }, record, save);
        } catch (error) {
            throw new SeedcordTypeError(
                SeedcordErrorCode.PluginTasksInvalidPattern,
                [key, file, pattern, cronerReason(error)],
                { cause: error }
            );
        }

        // saved so that switching back to the old pattern starts its count at zero too.
        // this runs after new CronJob() because saving an invalid pattern would delete the run history
        if (patternChanged) save(record);

        return { job, pattern, timezone };
    }

    public start(): void {
        this.started = true;
        this.syncAll();
    }

    public stop(): void {
        this.started = false;
        this.syncAll();
    }

    public sync(slot: TaskSlot): void {
        slot.sync(this.started);
    }

    public pause(slot: CronSlot): void {
        slot.cron.job.paused = true;
        this.sync(slot);
    }

    public resume(slot: CronSlot): void {
        slot.cron.job.paused = false;
        this.sync(slot);
    }

    public nextRun(slot: CronSlot): Date | null {
        return slot.paused ? null : slot.cron.job.nextRun();
    }

    public list(): CronStatus[] {
        return this.registry.cronSlots().map((slot) => ({
            key: slot.loaded.key,
            pattern: slot.cron.pattern,
            timezone: slot.cron.timezone,
            active: slot.cron.job.active,
            busy: slot.state.busy,
            nextRun: this.nextRun(slot),
            previousRun: slot.cron.job.previousRun()
        }));
    }

    private syncAll(): void {
        for (const slot of this.registry.cronSlots()) this.sync(slot);
    }
}

// keeps an earlier pause() or resume() because someone called it on purpose, whatever the pattern
function freshRecord(pattern: string, paused: CronRecord['paused']): CronRecord {
    return { pattern, runs: 0, lastRun: null, gapFrom: null, ...keepDefined({ paused }) };
}

// strips croner's 'CronPattern: ' prefix. croner shows a bad day or month off by one, like 32 as 31,
// and this keeps only the field name for those two
function cronerReason(error: unknown): string {
    return asError(error)
        .message.replace(/^CronPattern: /, '')
        .replace(/^(Invalid value for (?:day|month)): .*$/, '$1');
}

// returns startAt in epoch ms
function checkDates(
    loaded: LoadedTask,
    { startAt, stopAt }: Pick<CronMetadata, DateOption>,
    timezone: string | undefined
): number | undefined {
    const start = startAt === undefined ? undefined : readDate(loaded, 'startAt', startAt, timezone);
    const stop = stopAt === undefined ? undefined : readDate(loaded, 'stopAt', stopAt, timezone);

    if (start !== undefined && stop !== undefined && stop <= start) {
        throw new SeedcordTypeError(SeedcordErrorCode.PluginTasksInvalidOption, [
            optionOf(loaded, 'stopAt'),
            String(stopAt),
            `The task never runs because that isn't after its ${paint.bold('startAt')} of ${paint.sky(String(startAt))}. Move ${paint.bold('stopAt')} later.`
        ]);
    }

    return start;
}

// CronDate reads a date string in the task's timezone. new Date() would read it in the machine's
function readDate(
    loaded: LoadedTask,
    option: DateOption,
    value: NonNullable<CronMetadata[DateOption]>,
    timezone: string | undefined
): number {
    try {
        return new CronDate(value, timezone).getTime();
    } catch (error) {
        throw new SeedcordTypeError(
            SeedcordErrorCode.PluginTasksInvalidOption,
            [
                optionOf(loaded, option),
                String(value),
                `Croner can't read that as a date. Pass a ${paint.bold('Date')}, or an ISO 8601 string like ${paint.sky("'2027-01-01T09:00:00'")}. A string without an offset reads in the task's timezone.`
            ],
            { cause: error }
        );
    }
}

// croner's interval counts whole seconds
function readEvery(loaded: LoadedTask, every: string): number {
    const ms = parseDuration(every);
    if (ms === null) {
        throw new SeedcordTypeError(SeedcordErrorCode.InvalidDuration, [optionOf(loaded, 'every'), every]);
    }

    if (ms % SECOND_MS !== 0) {
        throw new SeedcordRangeError(SeedcordErrorCode.PluginTasksInvalidOption, [
            optionOf(loaded, 'every'),
            every,
            `croner spaces runs in whole seconds. Write a whole number of seconds or more, like ${paint.sky("'90s'")} or ${paint.sky("'2m'")}.`
        ]);
    }

    return ms / SECOND_MS;
}

function optionOf({ key, file }: LoadedTask, option: keyof CronMetadata): string {
    return `The ${paint.bold(option)} of the task ${paint.sky(key)} in ${paint.path(file)}`;
}
