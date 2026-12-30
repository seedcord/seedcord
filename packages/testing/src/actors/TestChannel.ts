import { DiscordSnowflake } from '@sapphire/snowflake';
import { MessageFlags, OverwriteType } from 'discord-api-types/v10';

import { requireTextChannel } from '#src/discord/channelRules';
import { requireOverwriteTarget, setOverwrites } from '#src/discord/overwrites';
import { bitsOf } from '#src/discord/permissions';
import { componentsV2In } from '#src/discord/schemas/layoutProblems';
import { messageBodies } from '#src/discord/schemas/message';
import { validate } from '#src/discord/schemas/validate';

import { ownGetters } from './ownGetters';
import { requireAccepted } from './requireAccepted';
import { requireChannel } from './requireChannel';
import { TestRole } from './TestRole';
import { TestUser } from './TestUser';
import { wrongArgument } from './wrongArgument';

import type { PermissionInput } from '#src/discord/permissions';
import type { ChannelState } from '#src/discord/state';
import type { World } from '#src/discord/World';
import type { IdOption } from './setupOptions';
import type { TestMember } from './TestMember';
import type { TestMessage } from './TestMessage';
import type { Views } from './Views';
import type { APIChannel, APIEmbed, APIMessageTopLevelComponent } from 'discord-api-types/v10';
import type { AllUnionFields } from 'type-fest';

type OrBuilder<Json> = Json | { toJSON(): Json };

/** The content of a message. Embeds and components can be discord.js builders. */
export interface MessageContent {
    readonly content?: string;
    readonly embeds?: readonly OrBuilder<APIEmbed>[];
    readonly components?: readonly OrBuilder<APIMessageTopLevelComponent>[];
}

interface PlainContent {
    readonly components?: readonly APIMessageTopLevelComponent[];
}

/** A channel, a thread, or a direct message. */
export class TestChannel {
    readonly #views: Views;
    readonly #channel: ChannelState;

    /** @internal */
    constructor(views: Views, channel: ChannelState) {
        this.#views = views;
        this.#channel = channel;
        ownGetters(this, 'name', 'id');
    }

    /** The channel's id. */
    public get id(): string {
        return this.#channel.id;
    }

    /** The channel's name. */
    public get name(): string {
        return this.#channel.name;
    }

    /** The text that mentions the channel in a message, like `<#123>`. */
    public get mention(): string {
        return `<#${this.id}>`;
    }

    /**
     * What Discord's API returns for this channel. Use it for anything that this class doesn't cover. A text channel
     * has `data.topic`, and a thread has `data.thread_metadata`.
     */
    public get data(): Readonly<AllUnionFields<APIChannel>> {
        // justified: show() builds what the API answers with
        return this.#views.session.world.show(this.#channel) as AllUnionFields<APIChannel>;
    }

    /** The channel's category. For a thread, it's the channel that the thread is in. */
    public get parent(): TestChannel | null {
        const parent = this.#views.session.world.channels.get(this.#channel.parent_id ?? '');
        return parent ? this.#views.channel(parent) : null;
    }

    /** The names of a forum's tags, or of the tags on one of its posts. */
    public get tags(): readonly string[] {
        const { thread, available_tags: own } = this.#channel;
        if (!thread) return own.map(({ name }) => name);
        const available = this.parent?.state.available_tags ?? [];
        return available.filter(({ id }) => thread.appliedTags.includes(id)).map(({ name }) => name);
    }

    /**
     * The messages in the channel, oldest first. That includes Discord's own messages, like the one for a member that
     * your bot adds to a thread. It doesn't include ephemeral messages. Read one of those from its reply.
     *
     * @throws A {@link SeedcordError} if someone deleted the channel.
     * @throws A {@link SeedcordError} if the bot is still handling something that the test just added, like a channel.
     *   `await discord.advance(0)` waits for it.
     */
    public get messages(): readonly TestMessage[] {
        const world = this.#readable();
        return world.messagesIn(this.#channel).map((message) => this.#views.message(message));
    }

    /**
     * The threads that someone started in the channel.
     *
     * @throws A {@link SeedcordError} if someone deleted the channel.
     * @throws A {@link SeedcordError} if the bot is still handling something that the test just added, like a channel.
     *   `await discord.advance(0)` waits for it.
     */
    public get threads(): readonly TestChannel[] {
        const children = this.#readable()
            .channels.values()
            .filter(({ thread, parent_id: parent }) => thread !== undefined && parent === this.id);
        return [...children].map((thread) => this.#views.channel(thread));
    }

    /** Whether someone deleted the channel. */
    public get deleted(): boolean {
        return !this.#views.session.world.channels.has(this.id);
    }

    /**
     * Adds a message from before the bot started, like a panel that it posted last week. The bot doesn't get an
     * event for it. Use `send()` to test what the bot does when someone sends a message.
     *
     * A gateway bot doesn't have this message in its cache. To get an event for a reaction on it, the bot's client
     * needs `Partials.Message` and `Partials.Reaction`, the same as in production.
     *
     * @example
     * ```ts
     * const panel = guild.general.message(guild.bot, { components: [new TicketPanel().component] });
     * await alice.click(panel, OpenTicket);
     * ```
     *
     * @param author - Who sent the message.
     * @param body - The text, or everything that's in the message.
     * @throws A {@link SeedcordError} if something else in the test has that id.
     * @throws A {@link SeedcordError} if Discord doesn't accept a message like this one.
     * @throws A {@link SeedcordError} if someone deleted the channel.
     */
    public message(author: TestUser, body: string | MessageContent, { id }: IdOption = {}): TestMessage {
        const { world, messages } = this.#views.session.discord;
        requireChannel(world, this.#channel);
        if (!(author instanceof TestUser)) throw wrongArgument('first', 'who sent the message, like guild.bot', author);
        const content = typeof body === 'string' ? { content: body } : body;
        const user = world.user(author.id);
        const message = requireAccepted('this message', () => {
            requireTextChannel(this.#channel);
            // eslint-disable-next-line unicorn/prefer-structured-clone -- structuredClone() doesn't call a builder's toJSON()
            const plain = JSON.parse(JSON.stringify(content)) as PlainContent; // justified: only the builders change
            const isV2 = componentsV2In(plain.components ?? []).some(() => true);
            const flags = isV2 ? MessageFlags.IsComponentsV2 : undefined;
            const sent = validate(messageBodies(user).create, { ...plain, flags });
            const extra = id !== undefined && {
                id: world.chosenId(id, world.messages),
                timestamp: new Date(DiscordSnowflake.timestampFrom(id)).toISOString()
            };
            return world.withoutEvents(() =>
                messages.post({ channel: this.#channel, author: user, body: sent, ...(extra && { extra }) })
            );
        });
        return this.#views.message(message);
    }

    /**
     * Gives a role or a member permissions in this channel.
     *
     * @throws A {@link SeedcordError} if someone deleted the channel.
     * @throws A {@link SeedcordError} for a thread or a direct message because they don't have permissions of their own.
     * @throws A {@link SeedcordError} if the role or the member isn't in this server.
     */
    public allow(target: TestRole | TestMember, ...permissions: PermissionInput[]): void {
        this.#overwrite(target, { allow: bitsOf(permissions), deny: 0n });
    }

    /**
     * Takes permissions from a role or a member in this channel.
     *
     * @throws A {@link SeedcordError} if someone deleted the channel.
     * @throws A {@link SeedcordError} for a thread or a direct message because they don't have permissions of their own.
     * @throws A {@link SeedcordError} if the role or the member isn't in this server.
     */
    public deny(target: TestRole | TestMember, ...permissions: PermissionInput[]): void {
        this.#overwrite(target, { allow: 0n, deny: bitsOf(permissions) });
    }

    /** @internal */
    public get state(): ChannelState {
        return this.#channel;
    }

    #readable(): World {
        const { session } = this.#views;
        requireChannel(session.world, this.#channel);
        session.requireSettled(this.name);
        return session.world;
    }

    #overwrite(target: TestRole | TestMember, change: { allow: bigint; deny: bigint }): void {
        const { session } = this.#views;
        requireChannel(session.world, this.#channel);
        const isRole = target instanceof TestRole;
        if (!isRole && !(target instanceof TestUser)) {
            throw wrongArgument('first', 'a role or a member, like guild.everyone or guild.bot', target);
        }
        const overwrites = this.#channel.permission_overwrites;
        const current = overwrites.find(({ id }) => id === target.id);
        const allow = (BigInt(current?.allow ?? 0) & ~change.deny) | change.allow;
        const deny = (BigInt(current?.deny ?? 0) & ~change.allow) | change.deny;
        const type = isRole ? OverwriteType.Role : OverwriteType.Member;
        const others = overwrites.filter((overwrite) => overwrite !== current);
        const changed = { id: target.id, type, allow: String(allow), deny: String(deny) };
        requireAccepted(`these permissions for ${target.name}`, () => {
            requireOverwriteTarget(session.world, this.#channel, target);
            session.setUp(() => setOverwrites(session.world, this.#channel, [...others, changed]));
        });
    }
}
