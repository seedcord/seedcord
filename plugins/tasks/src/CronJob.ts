import type { Cron } from 'croner';

export interface CronRecord {
    pattern: string;
    // the last pause() or resume() call. Without one, the task follows its paused option
    paused?: boolean;
    runs: number;
    lastRun: number | null;
    intervalReset: boolean;
}

// stop() stops the croner job because croner's pause() keeps a timer that keeps the process alive.
// start() builds a new croner job after that because croner can't start a stopped one again
export class CronJob {
    private cron: Cron;
    private scheduled = false;

    constructor(
        private readonly build: (lastRun?: number) => Cron,
        private readonly run: (claim: () => boolean) => Promise<void>,
        private readonly maxRuns: number | undefined,
        private record: CronRecord,
        private readonly save: (record: CronRecord) => void
    ) {
        this.cron = build();
    }

    public get paused(): boolean | undefined {
        return this.record.paused;
    }

    public set paused(paused: boolean) {
        this.write({
            ...this.record,
            paused,
            intervalReset: this.record.intervalReset || (!paused && !this.scheduled)
        });
    }

    public get active(): boolean {
        return this.cron.isRunning();
    }

    public start(): void {
        if (this.scheduled || this.exhausted()) return;

        if (this.cron.options.interval || this.cron.isStopped()) this.cron = this.build(this.intervalStart);

        this.cron.schedule(() => this.run(() => this.claim()));
        this.scheduled = true;
    }

    public stop(): void {
        this.scheduled = false;
        this.cron.stop();
    }

    public nextRun(): Date | null {
        if (this.exhausted()) return null;
        if (!this.cron.options.interval) return this.cron.nextRun();

        // with an interval, croner's nextRun() counts from now. nextRuns() counts from the last run, like croner's timer
        const cron = this.scheduled || this.cron.isStopped() ? this.cron : this.build(this.intervalStart);
        return cron.nextRuns(1)[0] ?? null;
    }

    public previousRun(): Date | null {
        return this.record.lastRun === null ? null : new Date(this.record.lastRun);
    }

    private get intervalStart(): number | undefined {
        return this.record.intervalReset ? undefined : (this.record.lastRun ?? undefined);
    }

    private exhausted(): boolean {
        return this.maxRuns !== undefined && this.record.runs >= this.maxRuns;
    }

    private claim(): boolean {
        if (this.exhausted()) return false;

        this.write({ ...this.record, runs: this.record.runs + 1, lastRun: Date.now(), intervalReset: false });
        if (this.exhausted()) this.stop();

        return true;
    }

    private write(record: CronRecord): void {
        this.record = record;
        this.save(record);
    }
}
