import { AsyncLocalStorage } from 'node:async_hooks';
import { syncBuiltinESMExports } from 'node:module';
import timers from 'node:timers';
import timersPromises from 'node:timers/promises';
import { promisify } from 'node:util';

import { delay } from 'es-toolkit/promise/delay';
import { vi } from 'vitest';

import { nextTurn } from '#src/nextTurn';

import { BotTimer } from './BotTimer';

import type { AnyFunction, EndTimeout } from './BotTimer';

export interface TimerWatcher {
    timeoutStarted(ms: number): EndTimeout;
    runTimer(call: () => unknown): void;
}

const GLOBALS = ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] as const;

type Timers = Readonly<Record<(typeof GLOBALS)[number], AnyFunction>>;

// how often Vitest moves the fake clock
const TICK_MS = 20;

const SHARED = Symbol.for('seedcord:testing:clock');

// justified: only workerd has this global, and the types here are for Node
const { scheduler: workerScheduler } = globalThis as { scheduler?: { wait: Wait } };

// the globals are always the `forwarders` because a library like discord.js copies setTimeout only once, when it loads.
// a forwarder calls the timers of the running test
export class TestClock {
    public readonly real = currentTimers();
    private readonly forwarders = this.forwardingTimers();
    private readonly globals = this.globalTimers();
    private hasNumberTimers = false;
    private readonly wait: Wait = workerScheduler
        ? workerWait(workerScheduler.wait.bind(workerScheduler))
        : (ms, options) => sleep(ms, undefined, options);
    private fake: Timers | undefined;
    private watcher: TimerWatcher | undefined;

    constructor() {
        // Vitest copies the real timers on the first call to this. call it before install(), otherwise it'll copy the
        // forwarders
        vi.isFakeTimers();
    }

    // each test file loads this module again, even with Vitest's isolate option off
    public static get shared(): TestClock {
        // justified: only this getter writes the key
        const holder = globalThis as { [SHARED]?: TestClock | undefined };
        holder[SHARED] ??= new TestClock();
        return holder[SHARED];
    }

    public install(): void {
        for (const name of GLOBALS) {
            Reflect.set(globalThis, name, this.globals[name]);
            Reflect.set(timers, name, this.forwarders[name]);
        }
        Reflect.set(timersPromises, 'setTimeout', sleep);
        Reflect.set(timersPromises, 'setInterval', every);
        Reflect.set(timersPromises.scheduler, 'wait', this.wait);
        if (workerScheduler) Reflect.set(workerScheduler, 'wait', this.wait);
    }

    // timers still run on their own, and discord.advance() can skip ahead. vi.useRealTimers() stops it
    public startFaking(): void {
        this.watcher = undefined;
        // workerd only allows a timer inside a test
        this.hasNumberTimers = this.startsNumberTimers();
        vi.useFakeTimers({ shouldAdvanceTime: true, toFake: [...GLOBALS, 'Date', 'Temporal', 'performance'] });
        this.fake = this.watched(currentTimers());
        this.install();
        keepUpWithRealTime();
        // workerd throws for syncBuiltinESMExports()
        if (!workerScheduler) syncBuiltinESMExports();
    }

    public get isFake(): boolean {
        return vi.isFakeTimers();
    }

    public get isReplaced(): boolean {
        return this.isFake && currentTimers().setTimeout !== this.globals.setTimeout;
    }

    public watch(watcher: TimerWatcher): void {
        this.watcher = watcher;
    }

    public clearTimers(): void {
        const [date, elapsed] = [Date.now(), performance.now()];
        vi.clearAllTimers();
        // clearAllTimers() also resets the clock. move it forward again, otherwise time would go backwards for the
        // restarted bot
        const missing = Math.ceil(elapsed - performance.now());
        // it's negative when real time already moved the clock past `elapsed`
        vi.advanceTimersByTime(Math.max(0, missing));
        vi.setSystemTime(date);
    }

    private forwardingTimers(): Timers {
        const follow =
            (name: keyof Timers): AnyFunction =>
            (...args) =>
                Reflect.apply((vi.isFakeTimers() && this.fake ? this.fake : this.real)[name], globalThis, args);
        const setTimeout = follow('setTimeout');
        // promisify(setTimeout) reads this
        Object.defineProperty(setTimeout, promisify.custom, { value: sleep });
        return {
            setTimeout,
            clearTimeout: follow('clearTimeout'),
            setInterval: follow('setInterval'),
            clearInterval: follow('clearInterval')
        };
    }

    // workerd's global timers are numbers with a compatibility date before 2026-02-10. its node:timers still returns
    // objects
    private globalTimers(): Timers {
        const numbered =
            (start: AnyFunction): AnyFunction =>
            (...args) => {
                const timer = start(...args);
                return this.hasNumberTimers ? Number(timer) : timer;
            };
        const setTimeout = numbered(this.forwarders.setTimeout);
        Object.defineProperty(setTimeout, promisify.custom, { get: () => (this.hasNumberTimers ? undefined : sleep) });
        return { ...this.forwarders, setTimeout, setInterval: numbered(this.forwarders.setInterval) };
    }

    private startsNumberTimers(): boolean {
        const timer = Reflect.apply(this.real.setTimeout, globalThis, [() => undefined, 0]);
        Reflect.apply(this.real.clearTimeout, globalThis, [timer]);
        return typeof timer === 'number';
    }

    private watched(fake: Timers): Timers {
        const pending = new Map<number, BotTimer>();
        // the bot file can start a timer before watch()
        const runTimer = (call: () => unknown): void => void (this.watcher ? this.watcher.runTimer(call) : call());
        const starting =
            (start: AnyFunction, clear: AnyFunction, repeats: boolean): AnyFunction =>
            (callback, ms, ...rest) => {
                const run = inContext(callback, (call) => {
                    timer.fired();
                    runTimer(call);
                });
                const timer = new BotTimer({
                    start: () => start(run, ms, ...rest),
                    clear,
                    repeats,
                    canRestartClosed: workerScheduler !== undefined,
                    pending,
                    beginWait: () => this.watcher?.timeoutStarted(Number(ms))
                });
                return timer;
            };
        const clearing =
            (clear: AnyFunction): AnyFunction =>
            (timer) => {
                // a bot can clear a timer by its number. without this lookup, the test would still wait for that timer
                const known = timer instanceof BotTimer ? timer : pending.get(Number(timer));
                return void (known ? known.close() : clear(timer));
            };
        return {
            setTimeout: starting(fake.setTimeout, fake.clearTimeout, false),
            clearTimeout: clearing(fake.clearTimeout),
            setInterval: starting(fake.setInterval, fake.clearInterval, true),
            clearInterval: clearing(fake.clearInterval)
        };
    }
}

// moves the clock when someone reads it. otherwise a loop like `while (Date.now() < end);` would never end because
// Vitest moves the clock from a timer
function keepUpWithRealTime(): void {
    const FakeDate = Date;
    const readDate = FakeDate.now.bind(FakeDate);
    const readPerformance = performance.now.bind(performance);
    let blockedMs = 0;
    let last = { fake: readDate(), real: vi.getRealSystemTime() };

    const keepUp = (): void => {
        const fake = readDate();
        const real = vi.getRealSystemTime();
        const behind = real - last.real - (fake - last.fake);
        // a test can move the clock back with vi.setSystemTime()
        if (fake < last.fake || behind <= 0) {
            last = { fake, real };
            return;
        }
        // Vitest moves the clock itself every TICK_MS
        if (behind <= TICK_MS) return;
        // set this first because the new Date() in vi.setSystemTime() calls keepUp() again
        last = { fake: fake + behind, real };
        vi.setSystemTime(last.fake);
        // performance.now() needs this because setSystemTime() only moves Date
        blockedMs += behind;
    };
    FakeDate.now = () => {
        keepUp();
        return readDate();
    };
    globalThis.Date = new Proxy(FakeDate, {
        construct: (target, args, newTarget) => {
            keepUp();
            // justified: Date's constructor returns an object
            return Reflect.construct(target, args, newTarget) as object;
        }
    });
    performance.now = () => {
        keepUp();
        return readPerformance() + blockedMs;
    };
}

interface WaitOptions {
    readonly signal?: AbortSignal | undefined;
}

type Wait = (ms: number, options?: WaitOptions) => Promise<void>;

// this replaces setTimeout from node:timers/promises because Vitest's version rejects with the signal's own reason. it
// runs on the test's clock because delay() calls the global setTimeout
async function sleep<Value>(ms = 1, value?: Value, { signal }: WaitOptions = {}): Promise<Value | undefined> {
    const stop = new AbortController();
    // without bind(), the kit would only wait one second for the handler that this abort resumes
    const abort = AsyncLocalStorage.bind(() => stop.abort());
    if (signal?.aborted) abort();
    signal?.addEventListener('abort', abort, { once: true });
    try {
        await delay(ms, { signal: stop.signal });
        return value;
    } catch {
        const error = new Error('The operation was aborted', { cause: signal?.reason });
        throw Object.assign(error, { name: 'AbortError', code: 'ABORT_ERR' });
    } finally {
        signal?.removeEventListener('abort', abort);
    }
}

function workerWait(realWait: Wait): Wait {
    return async (ms, { signal } = {}) => {
        signal?.throwIfAborted();
        await sleep(ms, undefined, { signal }).catch(() => {
            const stop = new AbortController();
            // if the abort comes during the wait, workerd rejects with a changed copy of the signal's reason. this call
            // gets that copy from workerd
            const rejected = realWait(1, stop);
            stop.abort(signal?.reason);
            return rejected;
        });
    };
}

// this replaces setInterval from node:timers/promises. a slow loop body doesn't move the next run, the same as in Node
async function* every<Value>(ms = 1, value?: Value, options?: WaitOptions): AsyncGenerator<Value | undefined> {
    const everyMs = Math.max(1, ms);
    let turn = nextTurn();
    for (let due = performance.now() + everyMs; ; due += everyMs) {
        const left = Math.round(due - performance.now());
        if (left > 0 || options?.signal?.aborted) await sleep(left, undefined, options);
        else await turn;
        // without this turn, other timers would never run if the loop's body doesn't wait for anything
        turn = nextTurn();
        yield value;
    }
}

function currentTimers(): Timers {
    // justified: this file only passes on arguments that its callers gave to the same function
    const read = (from: object, name: (typeof GLOBALS)[number]): AnyFunction => Reflect.get(from, name) as AnyFunction;
    return {
        setTimeout: read(globalThis, 'setTimeout'),
        clearTimeout: read(globalThis, 'clearTimeout'),
        setInterval: read(globalThis, 'setInterval'),
        clearInterval: read(globalThis, 'clearInterval')
    };
}

// a real timer keeps the async context of the code that started it. Vitest's fake timers don't
function inContext(callback: unknown, onRun: (call: () => unknown) => void): unknown {
    // setTimeout throws its own error for this
    if (typeof callback !== 'function') return callback;
    const restore = AsyncLocalStorage.snapshot();
    return function run(this: unknown, ...args: unknown[]): void {
        restore(() => onRun(() => Reflect.apply(callback, this, args)));
    };
}
