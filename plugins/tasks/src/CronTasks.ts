import { SeedcordErrorCode, paint } from '@seedcord/errors';
import { SeedcordRangeError, SeedcordTypeError } from '@seedcord/errors/internal';
import { keepDefined, parseDuration } from '@seedcord/utils';
import { asError } from '@seedcord/utils/internal';
import { Cron, CronDate } from 'croner';

import { CronJob } from './CronJob';
import { requireTimezone } from './requireTimezone';

import type { CronRecord } from './CronJob';
import type { TaskMetadata } from './decorators/RegisterTask';
import type { CronEntry, CronSlot, LoadedTask, TaskRegistry, TaskSlot } from './TaskRegistry';
import type { TaskRunner } from './TaskRunner';
import type { CronStatus } from './types/Tasks';
import type { KvCollection } from '@seedcord/core';

type CronMetadata = Extract<TaskMetadata, { kind: 'cron' }>;

const SECOND_MS = 1000;

export class CronTasks {
    private started = false;
    private readonly resumedInDev = new WeakSet<TaskSlot>();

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
        const build = (lastRun?: number): Cron => {
            const afterGap =
                lastRun !== undefined && gap.interval !== undefined ? lastRun + gap.interval * SECOND_MS : 0;
            const earliest = Math.max(startMs ?? 0, afterGap);
            return new Cron(pattern, {
                ...(timezone !== undefined && { timezone }),
                ...gap,
                ...keepDefined({ stopAt: meta.stopAt }),
                // croner waits up to one interval before the first run if startAt has passed
                ...(earliest > Date.now() && { startAt: new Date(earliest) })
            });
        };

        const save = (record: CronRecord): void => {
            const write = this.records.set(key, record).catch((error: unknown) => {
                loaded.logger.error(`couldn't save the cron state for ${paint.sky(key)}`, error);
            });
            void this.runner.track(write);
        };

        let job: CronJob;

        try {
            job = new CronJob(build, run, meta.maxRuns, pattern, save);
        } catch (error) {
            throw new SeedcordTypeError(
                SeedcordErrorCode.PluginTasksInvalidPattern,
                [key, file, pattern, cronerReason(error)],
                { cause: error }
            );
        }

        return { job, pattern, timezone, startsPaused: (meta.paused ?? false) || this.heldInDev };
    }

    public async restore(): Promise<void> {
        for (const slot of this.registry.cronSlots()) {
            const { job, pattern } = slot.cron;
            if (job.restored) continue;
            const { key } = slot.loaded;
            let record = await this.records.get(key);
            if (record && record.pattern !== pattern) {
                await this.records.delete(key);
                record = undefined;
            }
            if (record && this.heldInDev && !this.resumedInDev.has(slot)) record.paused = true;
            job.restore(record);
            if (this.started) this.sync(slot);
        }
    }

    public start(): void {
        this.started = true;
        this.syncAll();
    }

    public stop(): void {
        this.started = false;
        this.syncAll();
    }

    private sync(slot: TaskSlot): void {
        slot.sync(this.started);
    }

    public pause(slot: CronSlot): void {
        slot.cron.job.paused = true;
        this.sync(slot);
    }

    public resume(slot: CronSlot): void {
        if (this.heldInDev) this.resumedInDev.add(slot);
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
    { startAt, stopAt }: Pick<CronMetadata, 'startAt' | 'stopAt'>,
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
function readDate(loaded: LoadedTask, option: string, value: Date | string, timezone: string | undefined): number {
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

function optionOf({ key, file }: LoadedTask, option: string): string {
    return `The ${paint.bold(option)} of the task ${paint.sky(key)} in ${paint.path(file)}`;
}
