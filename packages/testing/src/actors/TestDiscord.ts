import { SeedcordErrorCode } from '@seedcord/errors';
import { SeedcordRangeError, SeedcordTypeError } from '@seedcord/errors/internal';
import { parseDuration } from '@seedcord/utils';
import { ApplicationIntegrationType, GatewayDispatchEvents, OAuth2Scopes } from 'discord-api-types/v10';

import { givePersonalRole } from '#src/discord/givePersonalRole';
import { guildCreatePayload, guildPayload } from '#src/discord/payloads';
import { bitsOf, NO_PERMISSIONS } from '#src/discord/permissions';
import { isErrorMatcher } from '#src/session/BotErrors';
import { setupProblem } from '#src/setupProblem';

import { nameOf, personNamed } from './personNamed';
import { SentEvents } from './SentEvents';
import { wrongArgument } from './wrongArgument';

import type { Method } from '#src/discord/ApiRequest';
import type { GuildState } from '#src/discord/state';
import type { ErrorMatcher } from '#src/session/BotErrors';
import type { TestCore } from '#src/session/TestCore';
import type { RouteCall, RoutePath } from './RouteCall';
import type { GatewayEvents } from './SentEvents';
import type { GuildOptions, UserOptions } from './setupOptions';
import type { TestGuild } from './TestGuild';
import type { TestUser } from './TestUser';
import type { Views } from './Views';
import type { WebhookEventName, WebhookEventPayloads } from '@seedcord/core';
import type { ValidDuration } from '@seedcord/utils';

type Jump = (ms: number) => Promise<void>;

/** The fake Discord that the bot is connected to. */
export class TestDiscord {
    readonly #views: Views;
    readonly #jump: Jump;
    readonly #events: SentEvents;

    /** @internal */
    constructor(views: Views, jump: Jump) {
        this.#views = views;
        this.#jump = jump;
        this.#events = new SentEvents(views.session);
    }

    /**
     * Adds another server that the bot is in. A gateway bot gets `GUILD_CREATE` if it's already running. The test's next
     * action waits until the bot has handled that.
     *
     * The bot's config can list server ids in `commands.guilds` and `bot.emojis`. The test's servers get those ids
     * first, in the same order. Pass an `id` for a server that your code looks up by its id.
     *
     * When the bot starts, the kit adds every other server that the config or `@RegisterCommand('guild', [...])` lists.
     * Pass the `id` of one to get it under your own name.
     *
     * Use `join()` to test what the bot does when someone adds it to a server.
     *
     * @throws A {@link SeedcordError} if the test already has a server with that name and you don't pass an `id`.
     * @throws A {@link SeedcordError} if something else in the test has that id.
     */
    public guild(name: string, options: GuildOptions = {}): TestGuild {
        return this.#views.session.setUp(() => this.#claimGuild(name, options) ?? this.#addGuild(name, options));
    }

    /**
     * The owner of a server adds the bot to it. A bot on `@seedcord/gateway` gets `GUILD_CREATE`. A bot on
     * `@seedcord/http` gets the `applicationAuthorized` webhook event.
     *
     * If a gateway bot also has a handler for that webhook event, send it with `webhookEvent()`.
     *
     * @example
     * ```ts
     * const server = await discord.join('New Server', { permissions: ['ManageChannels'] });
     * expect(server.general.messages.at(-1)?.text).toContain('Thanks for adding me');
     * ```
     *
     * @param server - The name of a new server, or a server that the bot left with `guild.bot.leave()`.
     * @param options - The permissions that the invite link asks for, and an `id` for a new server.
     * @returns The server, after the bot has handled the event.
     * @throws A {@link SeedcordError} if the bot is already in the server, or if it's banned from it.
     * @throws A {@link SeedcordError} if the test already has a server with that name and you don't pass an `id`.
     * @throws A {@link SeedcordError} if something else in the test has that id.
     */
    public join(server: string, options?: GuildOptions): Promise<TestGuild>;
    public join(server: TestGuild, options?: Pick<GuildOptions, 'permissions'>): Promise<TestGuild>;
    public join(server: string | TestGuild, options: GuildOptions = {}): Promise<TestGuild> {
        const { session } = this.#views;
        return this.#run('join', async () => {
            const guild = await session.change(`the bot joined ${nameOf(server, 'server')}`, () =>
                typeof server === 'string' ? this.#addGuild(server, options) : this.#addBack(server, options)
            );
            if (!session.receivesEvents) {
                await this.#events.sendToWebhook('applicationAuthorized', {
                    integration_type: ApplicationIntegrationType.GuildInstall,
                    scopes: [OAuth2Scopes.Bot, OAuth2Scopes.ApplicationsCommands],
                    user: guild.owner.account,
                    guild: guild.data
                });
            }
            return guild;
        });
    }

    #run<Result>(method: string, start: () => Promise<Result>): Promise<Result> {
        return this.#views.session.actions.run(`discord.${method}()`, start);
    }

    // a server that the kit added when the bot started. the bot is already in it
    #claimGuild(name: string, { id, permissions = [] }: GuildOptions): TestGuild | undefined {
        const { session } = this.#views;
        const state = id === undefined ? undefined : session.claimGuild(id);
        if (!state) return undefined;
        state.name = name;
        session.world.emit(GatewayDispatchEvents.GuildUpdate, guildPayload(session.world, state));
        const guild = this.#views.guild(state);
        guild.bot.grant(...permissions);
        return guild;
    }

    #addGuild(name: string, { id, permissions = [] }: GuildOptions): TestGuild {
        const bits = bitsOf(permissions);
        const { session } = this.#views;
        const { world } = session;
        if (id === undefined && world.guilds.values().some((other) => other.name === name)) {
            throw setupProblem(
                `This test already has a server named ${name}. To make a second one with that name, pass an id.`
            );
        }
        return this.#install(session.addGuild(name, id), bits);
    }

    #addBack(guild: TestGuild, { permissions = [] }: GuildOptions): TestGuild {
        if (guild.bot.inServer) throw setupProblem(`The bot is already in ${guild.name}.`);
        const bits = bitsOf(permissions);
        const { world } = this.#views.session;
        const state = world.guild(guild.id);
        world.withoutEvents(() => {
            const bot = world.addMember(state, world.bot, new Date());
            givePersonalRole(world, state, bot, NO_PERMISSIONS);
        });
        return this.#install(state, bits);
    }

    #install(state: GuildState, permissions: bigint): TestGuild {
        const { world } = this.#views.session;
        const guild = this.#views.guild(state);
        world.withoutEvents(() => guild.bot.grant(permissions));
        world.emit(GatewayDispatchEvents.GuildCreate, guildCreatePayload(world, state));
        return guild;
    }

    /**
     * Adds a user who installed the bot on their own account. They can use its commands in direct messages. The bot
     * can also send them messages there. If the test already has someone with that name, it's the same person. To add a
     * different person with that name, pass another `id`. A new person isn't in a server until you add them to one.
     *
     * @throws A {@link SeedcordError} if something else in the test has that id.
     * @throws A {@link SeedcordError} if you pass `createdAt` for someone who's already in the test.
     */
    public user(name: string, options: UserOptions = {}): TestUser {
        const { world } = this.#views.session;
        const user = personNamed(world, name, options);
        world.installs.add(user.id);
        return this.#views.user(user);
    }

    /** The person who owns your bot's app in the Developer Portal. They aren't in a server until you add them. */
    public get appOwner(): TestUser {
        return this.#views.user(this.#views.session.world.appOwner);
    }

    /**
     * Starts the bot. You only need this to test what the bot does by itself when it starts. A test's first action,
     * like `slash()`, also starts it.
     *
     * If the bot looks for a channel or a role when it starts, create that first and leave `core` out of the test's
     * arguments. With `core` there, the bot starts before the test does.
     *
     * @returns The running bot, the same as `core` in the test's arguments.
     *
     * @example
     * ```ts
     * const log = guild.channel('log', { id: Vars.logChannelId });
     * await discord.start();
     * expect(log.messages.at(-1)?.text).toBe('I am back');
     * ```
     */
    public start(): Promise<TestCore> {
        const { session } = this.#views;
        return this.#run('start', async () => {
            await session.start();
            return session.bot;
        });
    }

    /**
     * Moves the clock forward and waits until the bot has handled everything that was due.
     *
     * It waits for a timer's work if the timer's function returns its promise or passes it to `waitUntil()`. For other
     * slow work, like a scheduled task that calls a remote database, check the result in `vi.waitFor()`.
     *
     * This can return while a handler is still waiting for a later timer. You can then check the messages in the channel
     * so far, or act as someone else.
     *
     * Every timer in between runs. If your bot has a timer that runs each second, skipping a day can take more than a
     * second. Give a test like that a longer `timeout`.
     *
     * @example
     * ```ts
     * const counting = alice.slash('countdown', { seconds: 10 });
     * await discord.advance('5s');
     * await bob.send('hurry up');
     * await discord.advance('5s');
     * await counting;
     * ```
     *
     * @param duration - Milliseconds, or a duration like `'30m'`.
     * @throws A {@link SeedcordTypeError} if the text isn't a duration.
     * @throws A {@link SeedcordRangeError} if the number is negative or isn't finite.
     * @throws A {@link SeedcordError} if another `advance()` is still running.
     */
    public advance<const TText extends string>(duration: number | ValidDuration<TText>): Promise<void> {
        return this.#run('advance', async () => {
            const ms = typeof duration === 'number' ? duration : parseDuration(duration);
            if (ms === null) {
                throw new SeedcordTypeError(SeedcordErrorCode.InvalidDuration, ['discord.advance()', duration]);
            }
            if (!Number.isFinite(ms) || ms < 0) {
                const accepted = { unit: 'milliseconds', range: 'from 0 up' };
                throw new SeedcordRangeError(SeedcordErrorCode.InvalidDuration, ['discord.advance()', ms, accepted]);
            }
            await this.#views.session.moveClock(`the clock moved ${String(ms)}ms`, () => this.#jump(ms));
        });
    }

    /**
     * Stops the bot and starts it again with the same Discord. This cancels every timer and every prompt that the bot
     * was waiting on. Use it to test that a reminder still arrives when the bot restarts before it's due.
     * With the tasks plugin, that needs a `kv` driver in the bot's config because the default driver only uses memory.
     *
     * Only the bot file runs again. A variable at the top of any other file keeps its value, although a real restart
     * clears it.
     *
     * @returns The new bot. The `core` in the test's arguments is still the old one.
     *
     * @example
     * ```ts
     * await alice.slash('remind', { in: '1h', text: 'Tea' });
     * await discord.restart();
     * await discord.advance(60 * 60 * 1000);
     * expect(alice.dm.messages.at(-1)?.text).toContain('Tea');
     * ```
     */
    public restart(): Promise<TestCore> {
        return this.#run('restart', () => this.#views.session.restart());
    }

    /** The bot's errors so far, without the expected ones. The test fails if any are left at the end. */
    public get errors(): readonly Error[] {
        return this.#views.session.errors.all;
    }

    /**
     * Expects an error that the bot already hit, and returns it. The test then passes with that error.
     *
     * An error that your handler caught counts too. To test that your handler caught it, also check what the person
     * got back.
     *
     * @example
     * ```ts
     * await alice.slash('ban', { target: owner });
     * discord.expectError(RESTJSONErrorCodes.MissingPermissions);
     * ```
     *
     * @param matcher - A Discord error code, a `SeedcordErrorCode`, an error class, part of the message, or a regular
     *   expression for it.
     * @throws A {@link SeedcordError} if the bot didn't hit an error like that.
     * @throws A {@link SeedcordTypeError} if you pass an empty string, or `undefined`, like a code with a typo in its
     *   name.
     */
    public expectError(matcher: ErrorMatcher): Error {
        if (!isErrorMatcher(matcher)) {
            throw wrongArgument('first', 'an error code, an error class, or part of the message', matcher);
        }
        return this.#views.session.errors.expect(matcher);
    }

    /**
     * Sends the bot a gateway event that this package doesn't have a method for. The event doesn't change the test's
     * server, so a later request from the bot still returns the old data. An entitlement is the exception. When its
     * owner runs a command, `interaction.entitlements` includes it.
     *
     * @param event - The event's name in Discord's docs, like `'VOICE_STATE_UPDATE'`.
     * @param data - The event's payload. For a person in it, pass `alice.account`, or `alice.data` for a `member`. For a
     *   server, pass `guild.data`.
     * @throws A {@link SeedcordError} if Discord doesn't have that event.
     * @throws A {@link SeedcordError} if the payload has the `channel_id` of a server's channel but no `guild_id`, unless
     *   it's an ephemeral message.
     * @throws A {@link SeedcordError} if the bot runs on `@seedcord/http`, which doesn't receive gateway events.
     * @throws A {@link SeedcordError} if the payload has one of the test's own objects in it, like `alice`.
     */
    public dispatch<Name extends keyof GatewayEvents>(event: Name, data: GatewayEvents[Name]): Promise<void> {
        return this.#run('dispatch', () => this.#events.dispatch(event, data));
    }

    /**
     * Sends the bot a webhook event. After you send an entitlement, `interaction.entitlements` includes it when its
     * owner runs a command. A gateway bot gets entitlements from `dispatch()`.
     *
     * @example
     * ```ts
     * await discord.webhookEvent(WebhookEvents.EntitlementCreate, entitlement);
     * ```
     *
     * @param event - The event's name in seedcord, the same as in your handler.
     * @param data - The event's payload in Discord's docs. For a person in it, pass `alice.account`. For a server, pass
     *   `guild.data`.
     * @throws A {@link SeedcordError} if seedcord doesn't have that event.
     * @throws A {@link SeedcordError} if a gateway bot gets that event from the gateway.
     * @throws A {@link SeedcordError} if the bot refuses the request.
     * @throws A {@link SeedcordError} if the payload has one of the test's own objects in it, like `alice`.
     */
    public webhookEvent<Name extends WebhookEventName>(
        event: Name,
        data: WebhookEventPayloads[`${Name}`][0]
    ): Promise<void> {
        return this.#run('webhookEvent', () => this.#events.sendToWebhook(event, data));
    }

    /**
     * Answers a Discord route with your own function. Your bot gets this answer in place of the fake's. You can also
     * answer a route that the fake doesn't have.
     *
     * The test fails if your bot never calls the route and Discord's docs don't have it either. That's usually a typo
     * in the path.
     *
     * @example
     * ```ts
     * discord.route('GET', '/guilds/:guild/vanity-url', () => ({ code: 'seedcord', uses: 12 }));
     * ```
     *
     * @example
     * ```ts
     * // records the requests, and Discord still answers them
     * const banned = vi.fn(({ next }: RouteCall) => next());
     * discord.route('PUT', '/guilds/:guild/bans/:user', banned);
     * ```
     *
     * @example
     * ```ts
     * // Discord is down for the first message, and then works again
     * let calls = 0;
     * discord.route('POST', '/channels/:channel/messages', ({ next }) =>
     *     ++calls === 1 ? new Response(null, { status: 503 }) : next()
     * );
     * ```
     *
     * @example
     * ```ts
     * // Discord is slow. The test fails if the handler doesn't call defer() before it bans
     * discord.route('PUT', '/guilds/:guild/bans/:user', async ({ next }) => {
     *     await sleep(4000);
     *     return next();
     * });
     * const banning = mod.slash('ban', { target: spammer });
     * await discord.advance(4000);
     * await banning;
     * ```
     *
     * @param method - The HTTP method.
     * @param path - The path after `/api/v10`. Where Discord's docs have an id like `{guild.id}`, write `:guild` to match
     *   any server.
     * @param answer - Returns the response body, a `Response`, or `next()`. For an empty answer, return
     *   `new Response(null, { status: 204 })`. The test fails if this returns `undefined`.
     * @throws A {@link SeedcordError} if the path has a query in it. Read that from `query` in your function.
     */
    public route(method: Method, path: RoutePath, answer: (call: RouteCall) => unknown): void {
        if (typeof path !== 'string') {
            throw wrongArgument('second', "the path, like route('GET', '/channels/:channel', answer)", path);
        }
        this.#views.session.discord.addRoute(method, path, (request, next) => {
            const { path: called, params, query, body, reason } = request;
            const files = request.files.map(({ file }) => file);
            return answer({ method, path: called, params, query, body, files, reason, next });
        });
    }
}
