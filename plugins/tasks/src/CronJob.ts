import { keepDefined } from '@seedcord/utils';

import type { TaskOptions } from './types/Tasks';
import type { Cron } from 'croner';

export interface CronRecord {
    pattern: string;
    // the last pause() or resume() call. Without one, the task follows its paused option
    paused?: boolean;
    runs: number;
    lastRun: number | null;
    // the task's `every` wait starts at this time. resume() sets null because a resumed task skips that wait
    gapFrom: number | null;
}

export function freshRecord(pattern: string, paused?: CronRecord['paused']): CronRecord {
    return { pattern, runs: 0, lastRun: null, gapFrom: null, ...keepDefined({ paused }) };
}

// stop() stops the croner job because croner's pause() keeps a timer that keeps the process alive.
// start() builds a new croner job after that because croner can't start a stopped one again
export class CronJob {
    private cron: Cron;
    private scheduled = false;

    constructor(
        private readonly build: (gapFrom: number | null) => Cron,
        private readonly run: (claim: () => boolean) => Promise<void>,
        private readonly options: Pick<TaskOptions, 'maxRuns'> & { startsPaused: boolean },
        private record: CronRecord,
        private readonly save: (record: CronRecord) => void
    ) {
        this.cron = build(null);
    }

    public get paused(): boolean {
        return this.record.paused ?? this.options.startsPaused;
    }

    public set paused(paused: boolean) {
        const resumed = this.paused && !paused;
        this.write({ ...this.record, paused, ...(resumed && { gapFrom: null }) });
    }

    public get active(): boolean {
        return this.cron.isRunning();
    }

    public start(): void {
        if (this.scheduled || this.exhausted()) return;

        if (this.cron.options.interval || this.cron.isStopped()) this.cron = this.build(this.record.gapFrom);

        this.cron.schedule(() => this.run(() => this.claim()));
        this.scheduled = true;
    }

    public stop(): void {
        // croner returns null for the next run of a stopped job, even one that never started
        if (!this.scheduled) return;

        this.scheduled = false;
        this.cron.stop();
    }

    public reset(): void {
        // a running croner job still counts its interval from the last run
        this.stop();
        this.write(freshRecord(this.record.pattern));
    }

    public nextRun(): Date | null {
        if (this.exhausted()) return null;
        if (!this.cron.options.interval) return this.cron.nextRun();

        // with an interval, croner's nextRun() counts from now. nextRuns() counts from the last run, like croner's timer
        const cron = this.scheduled || this.cron.isStopped() ? this.cron : this.build(this.record.gapFrom);
        return cron.nextRuns(1)[0] ?? null;
    }

    public previousRun(): Date | null {
        return this.record.lastRun === null ? null : new Date(this.record.lastRun);
    }

    private exhausted(): boolean {
        const { maxRuns } = this.options;
        return maxRuns !== undefined && this.record.runs >= maxRuns;
    }

    private claim(): boolean {
        if (this.exhausted()) return false;

        const now = Date.now();
        this.write({ ...this.record, runs: this.record.runs + 1, lastRun: now, gapFrom: now });
        if (this.exhausted()) this.stop();

        return true;
    }

    private write(record: CronRecord): void {
        this.record = record;
        this.save(record);
    }
}
