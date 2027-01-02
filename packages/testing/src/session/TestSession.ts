import { paint } from '@seedcord/errors';

import { hasAnswer } from '#src/discord/answers';
import { nextTurn } from '#src/nextTurn';
import { setupProblem } from '#src/setupProblem';

import { ConfigSetup } from './ConfigSetup';
import { HostSlot } from './HostSlot';
import { StartedActions } from './StartedActions';
import { TestClock } from './TestClock';

import type { Activity } from '#src/connect/Activity';
import type { Connection } from '#src/connect/Connection';
import type { Discord } from '#src/discord/Discord';
import type { Interaction, NewInteraction } from '#src/discord/Interactions';
import type { GuildState } from '#src/discord/state';
import type { World } from '#src/discord/World';
import type { BotErrors } from './BotErrors';
import type { TimerWatcher } from './TestClock';
import type { TestCore } from './TestCore';
import type { CoreBase } from '@seedcord/core';

export interface BotRun {
    readonly bot: CoreBase;
    readonly url: URL;
    readonly connection: Connection;
    readonly activity: Activity;
}

interface TestSessionParts {
    readonly discord: Discord;
    readonly errors: BotErrors;
    readonly run: BotRun;
    readonly launch: () => Promise<BotRun>;
}

export class TestSession {
    public readonly discord: Discord;
    public readonly errors: BotErrors;
    public readonly actions = new StartedActions(() => this.untilJumped());
    private readonly configSetup: ConfigSetup;
    private readonly launch: () => Promise<BotRun>;
    private run: BotRun;
    private started: Promise<unknown> | undefined;
    private jumping: Promise<undefined> | undefined;

    constructor({ discord, errors, run, launch }: TestSessionParts) {
        this.discord = discord;
        this.errors = errors;
        this.run = run;
        this.launch = launch;
        this.configSetup = new ConfigSetup(run.bot, discord.world);
    }

    public get bot(): TestCore {
        // justified: these types describe the bot in the project that the session loaded
        return this.run.bot as TestCore;
    }

    public get url(): URL {
        return this.run.url;
    }

    private get connection(): Connection {
        return this.run.connection;
    }

    private get activity(): Activity {
        return this.run.activity;
    }

    public get world(): World {
        return this.discord.world;
    }

    public get receivesEvents(): boolean {
        return this.connection.receivesEvents;
    }

    // the first action starts the bot. what the test set up before then is already there when the bot connects
    public async start(): Promise<void> {
        if (TestClock.shared.isReplaced) {
            throw setupProblem(
                `vi.useFakeTimers() replaced this test's clock. Remove that call and use discord.advance() to skip ahead. ${paint.bold('@seedcord/testing')} already makes the timers fake in every test.`
            );
        }
        this.started ??= this.activity.run('the bot started', async (waitUntil) => {
            await this.configSetup.addMissing();
            await this.connection.start(waitUntil);
        });
        await this.started;
    }

    public addGuild(name: string, id = this.configSetup.nextGuildId()): GuildState {
        return this.world.addGuild(name, id);
    }

    public claimGuild(id: string): GuildState | undefined {
        return this.configSetup.claim(id);
    }

    public async interact(label: string, options: NewInteraction): Promise<Interaction> {
        await this.start();
        const { interaction, payload } = this.discord.interactions.create(options);
        await this.activity.run(label, (waitUntil) => this.connection.interaction(payload, waitUntil), {
            isAnswered: () => hasAnswer(this.world, interaction)
        });
        return interaction;
    }

    public async request(label: string, request: Request): Promise<Response> {
        await this.start();
        return this.activity.run(label, (waitUntil) => this.connection.request(request, waitUntil));
    }

    // changes something in Discord, and waits until the bot has handled the events
    public async change<Result>(label: string, apply: () => Result): Promise<Awaited<Result>> {
        await this.start();
        return this.activity.run(label, apply);
    }

    // a test can start an action without waiting for it, and then skip a wait inside it
    public async moveClock(label: string, move: () => Promise<void>): Promise<void> {
        if (!TestClock.shared.isFake) {
            throw setupProblem(
                `discord.advance() can't move the clock after vi.useRealTimers(). Remove the ${paint.bold('vi.useRealTimers()')} call.`
            );
        }
        // throw here, otherwise the two calls would wait for each other until the time limit
        if (this.jumping) {
            throw setupProblem(
                `This test called discord.advance() while another discord.advance() was still running. Put ${paint.bold('await')} before the first one.`
            );
        }
        const { promise, resolve } = Promise.withResolvers<undefined>();
        this.jumping = promise;
        try {
            await this.start();
            await this.activity.run(label, () => this.activity.jump(move));
        } finally {
            this.jumping = undefined;
            resolve(undefined);
        }
    }

    private async untilJumped(): Promise<void> {
        while (this.jumping) {
            await this.jumping;
            // without this, an action would reject before the test awaits it or calls advance() again
            await nextTurn();
        }
    }

    public untilAsleep(): Promise<void> {
        return this.activity.untilAsleep();
    }

    public watch<Result>(work: Promise<Result>): Promise<Result> {
        return this.activity.watch(work);
    }

    // asks for the activity each time because a restart replaces it
    public readonly timers: TimerWatcher = {
        timeoutStarted: (ms) => this.activity.timeoutStarted(ms),
        runTimer: (call) => this.activity.runTimer(call)
    };

    // a test calls guild.role() without await. its next action waits until the bot has handled the change
    public setUp<Result>(apply: () => Result): Result {
        return this.activity.setUp(apply);
    }

    // without this, a test that expects an empty channel would pass before the bot has sent its message
    public requireSettled(channel: string): void {
        if (!this.activity.isHandlingSetup) return;
        throw setupProblem(
            `The bot is still handling something that the test just added or changed, like a new channel. Call ${paint.bold('await discord.advance(0)')} before you read what's in #${channel}. If the bot sleeps first, advance by that time.`
        );
    }

    public event(name: string, data: object): Promise<void> {
        return this.change(`the ${name} event`, () => {
            this.connection.event(name, data);
        });
    }

    public async webhookEvent(name: string, payload: object): Promise<void> {
        await this.start();
        await this.activity.run(`the ${name} webhook event`, (waitUntil) =>
            this.connection.webhookEvent(payload, waitUntil)
        );
    }

    public async restart(): Promise<TestCore> {
        await this.start();
        await this.activity.reachTimers();
        await this.stop();
        this.started = undefined;
        TestClock.shared.clearTimers();
        HostSlot.free();
        this.run = await this.launch();
        await this.start();
        return this.bot;
    }

    // call this before finish() because that stops the bot
    public findSkippedWait(): Error | undefined {
        const action = this.activity.findSleeper();
        if (action === undefined) return undefined;
        return setupProblem(
            `After ${action}, a handler started a timer, and the test ended before that timer ran. Move the clock past it with ${paint.bold('await discord.advance(ms)')}, then check what the bot did. Otherwise the test passes even if the code that runs after the timer is broken.`
        );
    }

    public async finish(restoreClock: () => void): Promise<void> {
        try {
            await this.activity.settle('the test ended');
        } finally {
            // the bot's shutdown has timeouts, and they need a real clock
            restoreClock();
            if (this.started) await this.stop();
        }
        this.errors.throwUnexpected();
        this.discord.throwTypos();
    }

    private async stop(): Promise<void> {
        this.activity.abandon();
        await this.connection.stop();
    }
}
