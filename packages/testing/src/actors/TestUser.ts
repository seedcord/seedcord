import { ownGetters } from './ownGetters';

import type { Choice } from '#src/discord/Interactions';
import type { ChannelState } from '#src/discord/state';
import type {
    AutocompleteOption,
    MessageMenuName,
    PartialSlashOptions,
    SlashArguments,
    SlashRouteName,
    UserMenuName
} from './commandTypes';
import type { EmojiInput } from './emojiText';
import type { ComponentTarget } from './findComponent';
import type { SelectValue } from './pickedValues';
import type { ModalFieldValues } from './submittedModal';
import type { TestChannel } from './TestChannel';
import type { TestMessage } from './TestMessage';
import type { TestReply } from './TestReply';
import type { OptionInputs, SendOptions, UserActions } from './UserActions';
import type { Views } from './Views';
import type { REST } from '@discordjs/rest';
import type { APIUser } from 'discord-api-types/v10';
import type { Arrayable } from 'type-fest';

/**
 * Someone who uses the bot. Every action returns once the bot has finished with it, or when a handler starts to
 * wait for a click or an answer. It also returns when a handler shows a button or a menu and then sleeps for a
 * second or longer. Skip that wait with `discord.advance()`. The test fails if it ends before a handler's first wait
 * is over. The kit doesn't check later ones.
 *
 * A user from `discord.user()` acts in their direct messages with the bot.
 */
export class TestUser {
    readonly #views: Views;
    readonly #user: APIUser;
    readonly #actions: UserActions;

    /** @internal */
    constructor(views: Views, user: APIUser, channel: () => ChannelState) {
        this.#views = views;
        this.#user = user;
        this.#actions = views.actions(user, channel);
        ownGetters(this, 'name', 'id');
    }

    /** @internal */
    protected run<Result>(method: string, start: () => Promise<Result>): Promise<Result> {
        return this.#views.session.actions.run(`${this.name}.${method}()`, start);
    }

    /** @internal */
    protected act<Result>(
        method: keyof UserActions,
        start: (actions: UserActions) => Promise<Result>
    ): Promise<Result> {
        return this.run(method, () => start(this.#actions));
    }

    /** The user's id. */
    public get id(): string {
        return this.#user.id;
    }

    /** The user's name. */
    public get name(): string {
        return this.#user.username;
    }

    /** The user's account as Discord's API returns it, for anything that this class doesn't cover. */
    public get account(): Readonly<APIUser> {
        return this.#user;
    }

    /** The text that mentions the user in a message, like `<@123>`. */
    public get mention(): string {
        return `<@${this.id}>`;
    }

    /** The user's direct messages with the bot. */
    public get dm(): TestChannel {
        return this.#views.channel(this.#views.session.world.dmWith(this.#user));
    }

    /**
     * Turns off direct messages in the user's privacy settings. Discord then refuses the bot's messages to them with
     * `RESTJSONErrorCodes.CannotSendMessagesToThisUser`.
     */
    public closeDms(): void {
        this.#views.session.world.closedDms.add(this.id);
    }

    /**
     * Runs a slash command.
     *
     * @example
     * ```ts
     * const reply = await alice.slash('ban', { target: bob, reason: 'spam' });
     * expect(reply.text).toBe('Banned bob');
     * ```
     *
     * @param route - The command's route. A subcommand's route is `'command/subcommand'`.
     * @param args - The command's options by name.
     * @throws A {@link SeedcordError} if the bot didn't deploy the command, or if Discord hides it from this user.
     * @throws A {@link SeedcordTypeError} if Discord wouldn't accept an option.
     */
    public slash<Route extends SlashRouteName>(route: Route, ...args: SlashArguments<Route>): Promise<TestReply> {
        // justified: every shape of SlashArguments holds option values by name
        return this.act('slash', (actions) => actions.slash(route, args[0] as OptionInputs | undefined));
    }

    /**
     * Types in an option with autocomplete and returns the bot's suggestions.
     *
     * @param route - The command's route.
     * @param option - The name of the option.
     * @param text - The text in the option so far.
     * @param filled - The command's other options, when some are already filled in.
     */
    public autocomplete<Route extends SlashRouteName>(
        route: Route,
        option: AutocompleteOption<Route>,
        text: string,
        filled?: PartialSlashOptions<Route>
    ): Promise<readonly Choice[]> {
        // justified: every shape of PartialSlashOptions holds option values by name
        return this.act('autocomplete', (actions) => actions.autocomplete(route, option, text, filled));
    }

    /** Runs a command from the right-click menu of a user or a message. */
    public contextMenu(name: UserMenuName, target: TestUser): Promise<TestReply>;
    public contextMenu(name: MessageMenuName, target: TestMessage): Promise<TestReply>;
    public contextMenu(name: string, target: TestUser | TestMessage): Promise<TestReply> {
        return this.act('contextMenu', (actions) => actions.contextMenu(name, target));
    }

    /**
     * Clicks a button, or an item in an overflow menu.
     *
     * @example
     * ```ts
     * await alice.click(reply, 'Confirm');
     * await alice.click(reply, ConfirmId);
     * ```
     *
     * @param on - The message or the reply that the button is on.
     * @param button - The button's label, its custom id, or the `CustomId` that encoded it.
     * @throws A {@link SeedcordError} if the button isn't there, or if it's disabled.
     */
    public click(on: TestMessage, button: ComponentTarget): Promise<TestReply> {
        return this.act('click', (actions) => actions.click(on, button));
    }

    /**
     * Picks values in a select menu.
     *
     * @param on - The message or the reply that the menu is on.
     * @param menu - The menu's placeholder, its custom id, or the `CustomId` that encoded it.
     * @param values - What to pick. A string is an option's value, or its label if no option has that value.
     * @throws A {@link SeedcordError} if the menu isn't there, or if it doesn't take those values.
     */
    public select(on: TestMessage, menu: ComponentTarget, values: Arrayable<SelectValue>): Promise<TestReply> {
        return this.act('select', (actions) => actions.select(on, menu, [values].flat()));
    }

    /**
     * Fills in a modal and submits it.
     *
     * @example
     * ```ts
     * const form = await alice.slash('feedback');
     * const reply = await alice.submit(form, { message: 'love it' });
     * ```
     *
     * @param on - The reply that opened the modal.
     * @param fields - What to enter, by each input's custom id or label. An input keeps what the bot filled in
     *   when it isn't here.
     * @throws A {@link SeedcordError} if a field isn't in the modal, or if Discord wouldn't accept its value.
     */
    public submit(on: TestReply, fields: ModalFieldValues = {}): Promise<TestReply> {
        return this.act('submit', (actions) => actions.submit(on, fields));
    }

    /** Sends a message. What the bot sends back is in the channel's `messages`. */
    public send(content: string, options?: SendOptions): Promise<TestMessage> {
        return this.act('send', (actions) => actions.send(content, options));
    }

    /** Edits a message that this user sent. */
    public edit(message: TestMessage, content: string): Promise<void> {
        return this.act('edit', (actions) => actions.edit(message, content));
    }

    /** Deletes a message. Someone else's message needs the `ManageMessages` permission. */
    public delete(message: TestMessage): Promise<void> {
        return this.act('delete', (actions) => actions.delete(message));
    }

    /** Reacts to a message with an emoji like `'👍'`, or with a custom one from `guild.emoji()` or `Emojis`. */
    public react(on: TestMessage, emoji: EmojiInput): Promise<void> {
        return this.act('react', (actions) => actions.react(on, emoji));
    }

    /** Takes back a reaction. */
    public unreact(on: TestMessage, emoji: EmojiInput): Promise<void> {
        return this.act('unreact', (actions) => actions.unreact(on, emoji));
    }

    /**
     * Opens one of the bot's web pages in this user's browser. The browser keeps cookies and follows the bot's
     * redirects. When one leads to Discord's login page, the user accepts and comes back. To test what your bot does when
     * they cancel, answer `/oauth2/authorize` with `discord.route()`.
     *
     * It reaches the routes that your bot and its plugins answer. You can also use it for a request from another service,
     * like a webhook from GitHub. The files in the bot's `client/` and `public/` folders get a 404 because a test
     * doesn't build them.
     *
     * @example
     * ```ts
     * await alice.visit(core.oauth.loginUrl());
     * expect(await core.oauth.scopesOf(alice.id)).toContain('identify');
     * ```
     *
     * @example
     * ```ts
     * // the user cancels the login
     * discord.route('GET', '/oauth2/authorize', ({ query }) => {
     *     const back = new URL(query.get('redirect_uri') ?? '');
     *     back.searchParams.set('error', 'access_denied');
     *     back.searchParams.set('state', query.get('state') ?? '');
     *     back.searchParams.set('iss', 'https://discord.com');
     *     return Response.redirect(back.href);
     * });
     * await alice.visit(core.oauth.loginUrl());
     * ```
     *
     * @param target - An address, a path on the bot's `server.url`, or a `Request`.
     * @param init - The same options as `fetch()`, like `{ method: 'POST', body }`. With `redirect: 'manual'`, you get
     *   the first answer, also when it's a redirect. Use that to test what a visitor who isn't logged in gets.
     * @returns The last page. Its `url` is the address where the user ended up. If that page redirects to another
     *   site, you get the redirect itself.
     * @throws A {@link SeedcordError} if Discord would refuse the login.
     * @throws A {@link SeedcordError} if the address is on a website that isn't the bot's or Discord's.
     */
    public visit(target: string | URL | Request, init?: RequestInit): Promise<Response> {
        return this.run('visit', () => this.#views.browser(this.#user).visit(target, init));
    }

    /**
     * Calls Discord's API as this user, for anything that this class doesn't have a method for, like deleting a channel
     * or banning someone. Discord checks their permissions. Each call returns after the bot has handled the events for
     * it.
     *
     * @example
     * ```ts
     * const mod = guild.member('mod', { permissions: ['ManageChannels'] });
     * await mod.rest.delete(Routes.channel(log.id));
     * ```
     *
     * @throws A `DiscordAPIError` from a call that Discord refuses. Its message shows which permission they need.
     */
    public get rest(): REST {
        return this.#views.rest(this.#user);
    }
}
