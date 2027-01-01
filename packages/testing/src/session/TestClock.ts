import { AsyncLocalStorage } from 'node:async_hooks';
import { syncBuiltinESMExports } from 'node:module';
import timers from 'node:timers';
import timersPromises from 'node:timers/promises';
import { promisify } from 'node:util';

import { delay } from 'es-toolkit/promise/delay';
import { vi } from 'vitest';

import type { Scheduler } from 'node:timers/promises';

type EndTimeout = () => void;

export interface TimerWatcher {
    timeoutStarted(): EndTimeout;
    runTimer(call: () => unknown): void;
}

type AnyFunction = (...args: unknown[]) => unknown;

const GLOBALS = ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] as const;

// sleep is the setTimeout from node:timers/promises
type Timers = Readonly<Record<(typeof GLOBALS)[number] | 'sleep', AnyFunction>>;

// how often Vitest moves the fake clock
const TICK_MS = 20;

const SHARED = Symbol.for('seedcord:testing:clock');

// the globals are always the `forwarders` because a library like discord.js copies setTimeout only once, when it loads.
// a forwarder calls the timers of the running test
export class TestClock {
    public readonly real = currentTimers();
    private readonly forwarders = this.forwardingTimers();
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
            Reflect.set(globalThis, name, this.forwarders[name]);
            Reflect.set(timers, name, this.forwarders[name]);
        }
        const { sleep } = this.forwarders;
        Reflect.set(timersPromises, 'setTimeout', sleep);
        // Vitest doesn't fake this one
        const wait: Scheduler['wait'] = async (ms, options) => void (await sleep(ms, undefined, options));
        Reflect.set(timersPromises.scheduler, 'wait', wait);
        // justified: only workerd has this global, and the types here are for Node
        const { scheduler } = globalThis as { scheduler?: object };
        // delay() runs on the fake clock because it calls the global setTimeout
        if (scheduler) Reflect.set(scheduler, 'wait', delay);
    }

    // timers still run on their own, and discord.advance() can skip ahead. vi.useRealTimers() stops it
    public startFaking(): void {
        this.watcher = undefined;
        vi.useFakeTimers({ shouldAdvanceTime: true, toFake: [...GLOBALS, 'Date', 'Temporal', 'performance'] });
        const fake = currentTimers();
        // Vitest can't fake this one in workerd
        const canSleep = fake.sleep !== this.forwarders.sleep;
        this.fake = this.watched(canSleep ? fake : { ...fake, sleep: this.real.sleep });
        this.install();
        keepUpWithRealTime();
        // workerd throws for syncBuiltinESMExports()
        if (canSleep) syncBuiltinESMExports();
    }

    public get isFake(): boolean {
        return vi.isFakeTimers();
    }

    public get isReplaced(): boolean {
        return this.isFake && currentTimers().setTimeout !== this.forwarders.setTimeout;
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
        const sleep = follow('sleep');
        // promisify(setTimeout) reads this. workerd doesn't have it
        if (promisify.custom in this.real.setTimeout) {
            Object.defineProperty(setTimeout, promisify.custom, { value: sleep });
        }
        return {
            setTimeout,
            clearTimeout: follow('clearTimeout'),
            setInterval: follow('setInterval'),
            clearInterval: follow('clearInterval'),
            sleep
        };
    }

    private watched(fake: Timers): Timers {
        const timeouts = new Map<unknown, EndTimeout | undefined>();
        const end = (timer: unknown): void => {
            timeouts.get(timer)?.();
            timeouts.delete(timer);
        };
        // the bot file can start a timer before watch()
        const runTimer = (call: () => unknown): void => void (this.watcher ? this.watcher.runTimer(call) : call());
        return {
            ...fake,
            setTimeout: (callback, ...rest) => {
                const run = inContext(callback, (call) => {
                    end(timer);
                    runTimer(call);
                });
                const timer = fake.setTimeout(run, ...rest);
                timeouts.set(timer, this.watcher?.timeoutStarted());
                onUnref(timer, () => end(timer));
                return timer;
            },
            clearTimeout: (timer) => {
                end(timer);
                return fake.clearTimeout(timer);
            },
            setInterval: (callback, ...rest) => {
                const run = inContext(callback, runTimer);
                return fake.setInterval(run, ...rest);
            },
            // justified: this function always returns a promise
            sleep: (...args) => (fake.sleep(...args) as Promise<unknown>).finally(this.watcher?.timeoutStarted())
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

function currentTimers(): Timers {
    // justified: this file only passes on arguments that its callers gave to the same function
    const read = (from: object, name: (typeof GLOBALS)[number]): AnyFunction => Reflect.get(from, name) as AnyFunction;
    return {
        setTimeout: read(globalThis, 'setTimeout'),
        clearTimeout: read(globalThis, 'clearTimeout'),
        setInterval: read(globalThis, 'setInterval'),
        clearInterval: read(globalThis, 'clearInterval'),
        sleep: read(timersPromises, 'setTimeout')
    };
}

// a handler with only an unref'd timer open is still working. core sets one for its slow answer warning
function onUnref(timer: unknown, run: () => void): void {
    // in workerd a timer is only a number
    if (typeof timer !== 'object' || timer === null || !('unref' in timer)) return;
    timer.unref = () => {
        run();
        return timer;
    };
}

// a real timer keeps the async context of the code that started it. Vitest's fake timers don't
function inContext(callback: unknown, onRun: (call: () => unknown) => void): unknown {
    // setTimeout throws its own error for this
    if (typeof callback !== 'function') return callback;
    const restore = AsyncLocalStorage.snapshot();
    return function run(this: unknown, ...args: unknown[]): void {
        // justified: only a function gets here
        restore(() => onRun(() => Reflect.apply(callback as AnyFunction, this, args)));
    };
}
