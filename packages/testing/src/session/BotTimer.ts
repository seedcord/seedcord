export type AnyFunction = (...args: unknown[]) => unknown;
export type EndTimeout = () => void;

interface BotTimerOptions {
    readonly start: () => unknown;
    readonly clear: AnyFunction;
    readonly repeats: boolean;
    // workerd restarts a cleared timer on refresh(). Node and Bun don't
    readonly canRestartClosed: boolean;
    readonly pending: Map<number, BotTimer>;
    readonly beginWait: () => EndTimeout | undefined;
}

// bots need this because Vitest's own timers don't have close(). in workerd, those timers are plain numbers
export class BotTimer {
    private readonly id: number;
    private started: unknown;
    private state: 'pending' | 'fired' | 'closed' = 'pending';
    private isRef = true;
    private endWait: EndTimeout | undefined;

    constructor(private readonly options: BotTimerOptions) {
        this.started = options.start();
        this.id = Number(this.started);
        this.update('pending');
    }

    public fired(): void {
        this.update('fired');
        // an interval is pending again after each run. its old wait has to end first because a test would otherwise fail
        // for a handler that updates a message on an interval and never stops
        if (this.options.repeats) this.update('pending');
    }

    public ref(): this {
        this.isRef = true;
        this.update(this.state);
        return this;
    }

    public unref(): this {
        this.isRef = false;
        this.update(this.state);
        return this;
    }

    public hasRef(): boolean {
        return this.isRef;
    }

    public refresh(): this {
        if (this.state === 'closed' && !this.options.canRestartClosed) return this;
        this.options.clear(this.started);
        this.started = this.options.start();
        this.update('pending');
        return this;
    }

    public close(): this {
        this.options.clear(this.started);
        this.update('closed');
        return this;
    }

    public [Symbol.dispose](): void {
        this.close();
    }

    public [Symbol.toPrimitive](): number {
        return this.id;
    }

    private update(state: typeof this.state): void {
        this.state = state;
        const isPending = state === 'pending';
        if (isPending) this.options.pending.set(this.id, this);
        else this.options.pending.delete(this.id);
        // skip unref'd timers because @seedcord/core starts one for each interaction, to warn when the bot answers late
        if (isPending && this.isRef) {
            this.endWait ??= this.options.beginWait();
            return;
        }
        this.endWait?.();
        this.endWait = undefined;
    }
}
