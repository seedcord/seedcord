import { setupProblem } from '#src/setupProblem';

import { componentsOf } from './findComponent';
import { textOf } from './textOf';

import type { ChannelState, MessageState } from '#src/discord/state';
import type { TestComponent } from './findComponent';
import type { TestChannel } from './TestChannel';
import type { TestUser } from './TestUser';
import type { Views } from './Views';
import type { APIMessage } from 'discord-api-types/v10';

export const PRINTED = [
    'author',
    'text',
    'components',
    'ephemeral',
    'id'
] as const satisfies readonly (keyof TestMessage)[];

/**
 * A message in the fake Discord. It always shows the message as it is now, edits included.
 *
 * In a snapshot test, use `text` or `data.components` because the message's own id and timestamp change on every run.
 * A mention or a custom id can have someone's id in it. That id also changes unless you give the person a fixed one,
 * like `guild.member('alice', { id: '1100000000000000300' })`.
 */
export class TestMessage {
    readonly #views: Views;
    readonly #read: () => MessageState;

    /** @internal */
    constructor(views: Views, read: () => MessageState) {
        this.#views = views;
        this.#read = read;
    }

    /** The message's id. */
    public get id(): string {
        return this.state.data.id;
    }

    /**
     * The channel that the message is in.
     *
     * @throws A {@link SeedcordError} if someone deleted the channel.
     */
    public get channel(): TestChannel {
        const channel = this.#channel;
        if (!channel) throw setupProblem('Someone deleted the channel that this message was in.');
        return this.#views.channel(channel);
    }

    get #channel(): ChannelState | undefined {
        return this.#views.session.world.channels.get(this.state.data.channel_id);
    }

    /**
     * Who sent the message. In a server, this is the same member that `guild.member()` returned. For a webhook's
     * message, this has the name that the message shows.
     *
     * @example
     * ```ts
     * expect(message.author.id).toBe(alice.id);
     * ```
     */
    public get author(): TestUser {
        const channel = this.#channel;
        const guild = channel && this.#views.session.world.guildOf(channel);
        return this.#views.personIn(guild, this.state.data.author);
    }

    /**
     * The text of the message, one line for each part: its content, its embeds, and its text displays. An embed field
     * reads `name: value`. The labels of buttons are in `components`.
     */
    public get text(): string {
        return textOf(this.state.data);
    }

    /**
     * The buttons, select menus, and overflow menu items on the message, in the order that a person sees them.
     *
     * @example
     * ```ts
     * expect(reply.components).toMatchObject([{ label: 'Back', disabled: true }, { label: 'Next' }]);
     * ```
     */
    public get components(): readonly TestComponent[] {
        return componentsOf(this.state.data);
    }

    /** Whether only one person can see the message. */
    public get ephemeral(): boolean {
        return this.state.visibleTo !== undefined;
    }

    /** Whether someone deleted the message. You can still read a message after that. */
    public get deleted(): boolean {
        return !this.#views.session.world.messages.has(this.id);
    }

    /**
     * The message as Discord's API returns it, for anything that this class doesn't cover. The `url` of an attachment
     * works with `fetch()`.
     */
    public get data(): Readonly<APIMessage> {
        return this.#views.session.discord.messages.fullView(this.state);
    }

    /** @internal */
    public get state(): MessageState {
        return this.#read();
    }
}
