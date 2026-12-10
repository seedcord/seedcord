async function settled(...tasks: Promise<unknown>[]): Promise<void> {
    await Promise.allSettled(tasks);
}

export interface WriteWatch {
    // true if a write to this key is still in progress, or wrapped up at some
    // point after the watch started
    overlaps(key: string): boolean;
    stop(): void;
}

export class KeyedQueue {
    private readonly tails = new Map<string, Promise<void>>();
    private readonly runTails = new Map<string, Promise<void>>();
    private readonly watches = new Set<Set<string>>();

    // workers freezes a task once the request that kicked it off is done. the task's promise just hangs
    // forever after that and then every task queued behind it on the same key hangs with it. `keepOpen` gets
    // handed every task, and then the caller can pass each one to `waitUntil` to keep it alive
    constructor(private readonly keepOpen: (task: Promise<void>) => void = () => undefined) {}

    public run<TResult>(key: string, task: () => Promise<TResult>): Promise<TResult> {
        const run = (this.tails.get(key) ?? Promise.resolve()).then(task);
        const tail = settled(run).then(() => {
            for (const finished of this.watches) finished.add(key);
        });
        this.track(this.tails, key, tail);
        this.track(this.runTails, key, tail);
        this.keepOpen(tail);
        return run;
    }

    public read<TResult>(key: string, task: () => Promise<TResult>): Promise<TResult> {
        // reads don't line up behind other reads. on a networked backend that waiting
        // could actually add up fast when a key gets busy and slow everything down
        const read = (this.runTails.get(key) ?? Promise.resolve()).then(task);
        // any run() that comes after this has to wait for this read to finish first
        const tail = settled(this.tails.get(key) ?? Promise.resolve(), read);
        this.track(this.tails, key, tail);
        this.keepOpen(tail);
        return read;
    }

    public watchWrites(): WriteWatch {
        const finished = new Set<string>();
        this.watches.add(finished);
        return {
            overlaps: (key) => this.runTails.has(key) || finished.has(key),
            stop: () => void this.watches.delete(finished)
        };
    }

    private track(tails: Map<string, Promise<void>>, key: string, tail: Promise<void>): void {
        tails.set(key, tail);
        void tail.then(() => {
            if (tails.get(key) === tail) tails.delete(key);
        });
    }
}
