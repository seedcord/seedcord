import { AsyncLocalStorage } from 'node:async_hooks';

import { SeedcordErrorCode } from '@seedcord/errors';
import { SeedcordError } from '@seedcord/errors/internal';

import { nextTurn } from '#src/nextTurn';

import type { Discord } from '#src/discord/Discord';
import type { MessageState } from '#src/discord/state';
import type { WaitUntil } from './Connection';
import type { requestScope } from '@seedcord/core/internal';

// a handler's last promise can start one more piece of work a turn later
const QUIET_TURNS = 3;
const WORK_GRACE_MS = 25;
// an http bot first checks the request's signature on another thread. that can be slow on a busy machine
const ANSWER_GRACE_MS = 1000;
// if a handler runs a query while its timer is open, the action returns after 250 ms even if the query isn't done
const CLICK_GRACE_MS = 250;
// a user can click a button during a sleep of this length
const LONG_SLEEP_MS = 1000;
const LOOSE_WORK_MS = 1000; // stop waiting after this because a timer can start a loop that never ends

// the real clock, saved before a test fakes it
const realNow = performance.now.bind(performance);

// one thing a test did, and the work it started in the bot
interface Action {
    readonly label: string | undefined;
    // the test can't await a call like guild.role(). this is true until settle() has waited for the bot
    isUnsettled: boolean;
    readonly running: Set<Promise<unknown>>;
    // client listeners that a handler added, like a collector that waits for a click
    waitingOn: number;
    readonly openTimeouts: Set<{ readonly isLong: boolean; readonly isRepeat: boolean }>;
    readonly sentWithComponents: Set<MessageState>;
    readonly isAnswered: () => boolean;
    // true once its work is done. one of its timers can still run after that
    isOver: boolean;
    returnedEarly: boolean;
    wasAdvanced: boolean;
    giveUpAt: number;
}

const newAction = (label?: string, giveUpAt = Infinity): Action => ({
    label,
    isUnsettled: false,
    running: new Set(),
    waitingOn: 0,
    openTimeouts: new Set(),
    sentWithComponents: new Set(),
    isAnswered: () => true,
    isOver: false,
    returnedEarly: false,
    wasAdvanced: false,
    giveUpAt
});

const isAsleep = ({ running, openTimeouts }: Action): boolean => running.size > 0 && openTimeouts.size > 0;
const sleepsLong = (action: Action): boolean =>
    isAsleep(action) && action.openTimeouts.values().some(({ isLong }) => isLong);
const isLeftAsleep = (action: Action): boolean => action.returnedEarly && sleepsLong(action);
// a repeat doesn't count because some handlers never finish, like one that edits a message every minute
const isUntested = (action: Action): boolean =>
    isLeftAsleep(action) && action.openTimeouts.values().some(({ isLong, isRepeat }) => isLong && !isRepeat);

export class Activity {
    private readonly current = new AsyncLocalStorage<Action>();
    private readonly actions = new Set<Action>();
    private readonly listeners = new Map<unknown, Action>();
    private readonly abandoned = new AbortController();
    private hasLooseWork = false;
    private isJumping = false;

    constructor(
        // the bot's own copy. waitUntil() in a handler reads it
        private readonly scope: typeof requestScope,
        private readonly discord: Pick<Discord, 'busy' | 'awaitsAnswer' | 'isUsable'>,
        private readonly busyLimitMs: () => number
    ) {}

    // what the test did before the running code. for a timer, that's the action that started it
    public get label(): string | undefined {
        return this.current.getStore()?.label;
    }

    public async run<Result>(
        label: string,
        start: (waitUntil: WaitUntil) => Result,
        options: Partial<Pick<Action, 'isAnswered'>> = {}
    ): Promise<Awaited<Result>> {
        const action = { ...newAction(label), ...options };
        // settle() also waits for this result. its time limit has to include a start() that never ends
        const result = this.begin(start, action);
        await this.settle(label, action);
        action.isOver = action.running.size === 0;
        action.returnedEarly = !action.isOver;
        return await result;
    }

    // doesn't wait for the bot. the next settle() does
    public setUp<Result>(apply: () => Result): Result {
        return this.begin(apply, { ...newAction(), isUnsettled: true });
    }

    public get isHandlingSetup(): boolean {
        return this.actions.values().some(({ isUnsettled, running }) => isUnsettled && running.size > 0);
    }

    private begin<Result>(start: (waitUntil: WaitUntil) => Result, action: Action): Result {
        const waitUntil: WaitUntil = (work) => {
            const target = action.isOver ? (this.current.getStore() ?? action) : action;
            const forget = (): void => void target.running.delete(work);
            target.running.add(work);
            this.actions.add(target);
            work.then(forget, forget);
        };
        const scope = { waitUntil, abandoned: this.abandoned.signal };
        const result = this.current.run(action, () => this.scope.run(scope, () => start(waitUntil)));
        if (result instanceof Promise) waitUntil(result);
        return result;
    }

    // work that the bot started outside a handler, like a fetch in a timer
    public watch<Result>(work: Promise<Result>): Promise<Result> {
        const action = newAction(this.label, realNow() + LOOSE_WORK_MS);
        action.running.add(work);
        this.actions.add(action);
        this.hasLooseWork = true;
        return work.finally(() => action.running.delete(work));
    }

    // a timer from the bot's start needs a new action. the start's own action counts as asleep because the bot's other
    // timers are still open in it
    public runTimer(call: () => unknown): void {
        const isOver = this.current.getStore()?.isOver === true;
        const result = isOver ? this.current.run(newAction(this.label), call) : call();
        this.hasLooseWork = true;
        // Vitest reports this promise when it rejects
        if (result instanceof Promise) void this.watch(result);
    }

    public timeoutStarted(ms: number): () => void {
        const action = this.current.getStore();
        if (!action) return () => undefined;
        const timeout = { isLong: ms >= LONG_SLEEP_MS, isRepeat: action.wasAdvanced };
        action.openTimeouts.add(timeout);
        action.giveUpAt = Infinity;
        return () => {
            action.openTimeouts.delete(timeout);
            action.wasAdvanced ||= this.isJumping;
            // a handler never finishes if another one calls clearTimeout() on the timer that it awaits
            if (this.current.getStore() !== action) action.giveUpAt = realNow() + LOOSE_WORK_MS;
        };
    }

    public componentsShown(message: MessageState): void {
        this.current.getStore()?.sentWithComponents.add(message);
    }

    // a test must be able to click Undo before the handler's timer runs
    private awaitsClick(action: Action): boolean {
        if (!sleepsLong(action) || !action.isAnswered()) return false;
        return action.sentWithComponents.values().some((message) => this.discord.isUsable(message));
    }

    // returns when every handler has finished or waits for a user. with `own`, it doesn't wait for a sleeping handler of
    // another action. otherwise a test couldn't act while one handler sleeps
    public async settle(label: string, own?: Action): Promise<void> {
        const started = realNow();
        const limitMs = this.busyLimitMs();
        const isIgnored = (action: Action): boolean => {
            if (own === undefined) return isLeftAsleep(action);
            return action === own ? this.awaitsClick(own) : isAsleep(action);
        };
        do {
            let quiet = 0;
            while (quiet < QUIET_TURNS) {
                await nextTurn();
                quiet = this.isBusy(isIgnored) ? 0 : quiet + 1;
                if (realNow() - started > limitMs) {
                    throw new SeedcordError(SeedcordErrorCode.TestingBotStillBusy, [label, limitMs]);
                }
            }
        } while (await this.continues(isIgnored, own));
        this.hasLooseWork = false;
        for (const action of this.actions) action.isUnsettled = false;
    }

    public findSleeper(): string | undefined {
        return this.actions.values().find(isUntested)?.label;
    }

    // isBusy() can be false while the bot still works:
    // - after a handler opens a collector until it calls Discord
    // - in a collector's callback because discord.js doesn't wait for it
    // - after a timer's callback starts work and doesn't return its promise
    // - in work with a timeout, like a query with a time limit
    private async continues(isIgnored: (action: Action) => boolean, own: Action | undefined): Promise<boolean> {
        if (this.listeners.size === 0 && !this.hasLooseWork && !this.isBusy()) return false;
        const since = realNow();
        while (realNow() - since < this.graceMs(own)) {
            await nextTurn();
            if (this.isBusy(isIgnored)) return true;
        }
        return false;
    }

    private graceMs(own: Action | undefined): number {
        if (this.discord.awaitsAnswer) return ANSWER_GRACE_MS;
        return own && this.awaitsClick(own) ? CLICK_GRACE_MS : WORK_GRACE_MS;
    }

    // without this, the bot's shutdown waits 5 seconds for a handler with an open prompt
    public abandon(): void {
        this.abandoned.abort();
    }

    public async jump(move: () => Promise<void>): Promise<void> {
        await this.reachTimers();
        this.isJumping = true;
        try {
            await move();
        } finally {
            this.isJumping = false;
        }
    }

    // waits until every running handler sleeps. otherwise a test could move the clock past Discord's 3 seconds before
    // the bot has read the interaction. a query with a time limit has a timer too, although it isn't asleep
    public async reachTimers(): Promise<void> {
        const own = this.current.getStore();
        for (let turn = 0; turn < QUIET_TURNS; turn += 1) await nextTurn();
        const started = realNow();
        const limitMs = this.busyLimitMs();
        let lastActive = started;
        while (this.isBusy((action) => action === own) && realNow() - started < limitMs) {
            if (this.isAnotherAwake(own)) lastActive = realNow();
            else if (realNow() - lastActive > WORK_GRACE_MS) return;
            await nextTurn();
        }
    }

    // discord.advance() calls this between two timers because the first one can wake a handler that then sleeps again
    public async untilAsleep(): Promise<void> {
        const own = this.current.getStore();
        const started = realNow();
        do await nextTurn();
        while (this.isAnotherAwake(own) && realNow() - started < LOOSE_WORK_MS);
    }

    private isAnotherAwake(own: Action | undefined): boolean {
        return this.isBusy((action) => action === own || isAsleep(action));
    }

    private isBusy(isIgnored: (action: Action) => boolean = () => false): boolean {
        // a stopped bot never finishes its work
        if (this.abandoned.signal.aborted) return false;
        for (const action of this.actions) if (action.running.size === 0) this.actions.delete(action);
        const now = realNow();
        const isWorking = (action: Action): boolean =>
            action.waitingOn === 0 && now < action.giveUpAt && !isIgnored(action);
        return this.discord.busy || this.actions.values().some(isWorking);
    }

    // a handler that adds a listener waits for something a user does
    public watchListeners(emitter: NodeJS.EventEmitter): void {
        emitter.on('removeListener', (_event: string, listener: unknown) => {
            const action = this.listeners.get(listener);
            if (!action) return;
            this.listeners.delete(listener);
            action.waitingOn -= 1;
        });
        // keep this below the removeListener listener, otherwise it'll count that one too
        emitter.on('newListener', (_event: string, listener: unknown) => {
            const action = this.current.getStore();
            if (!action || this.listeners.has(listener)) return;
            this.listeners.set(listener, action);
            action.waitingOn += 1;
        });
    }
}
